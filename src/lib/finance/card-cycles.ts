import { addDays, addMonths, differenceInCalendarDays, endOfDay, format, startOfDay, subDays } from "date-fns";
import type { Account } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ZERO } from "@/lib/money";
import { balancesAtCutoffs, type HistoryTxn } from "@/lib/finance/history";
import { clampBillingDay, withBillingDay } from "@/lib/finance/credit-cards";

/**
 * Credit card statement cycles and utilisation.
 *
 * A statement closes on `statementDay` each month and covers the days since the
 * previous close. Its payment is due on `dueDay`, in the same month when the due
 * day comes after the statement day, otherwise the month after (the same rule as
 * the dashboard's due dates and the "pay statement" amount).
 */

export interface CycleWindow {
  /** First day of the cycle (the day after the previous statement). */
  start: Date;
  /** Statement date: the last day of the cycle. */
  close: Date;
  /** Payment due date for this statement. */
  due: Date;
}

/** The statement window that closes in the month of `monthAnchor`. */
export function cycleForMonth(monthAnchor: Date, statementDay: number, dueDay: number): CycleWindow {
  const s = clampBillingDay(statementDay);
  const d = clampBillingDay(dueDay);
  const close = withBillingDay(monthAnchor, s);
  const previousClose = withBillingDay(addMonths(monthAnchor, -1), s);
  const due = withBillingDay(d <= s ? addMonths(monthAnchor, 1) : monthAnchor, d);
  return { start: addDays(previousClose, 1), close, due };
}

/**
 * The open cycle (closing today or later) and up to `count` closed ones before
 * it, most recent first.
 */
export function cycleWindows(statementDay: number, dueDay: number, now: Date, count: number) {
  const today = startOfDay(now);
  let open = cycleForMonth(today, statementDay, dueDay);
  if (open.close < today) open = cycleForMonth(addMonths(today, 1), statementDay, dueDay);
  const closed: CycleWindow[] = [];
  for (let i = 1; i <= count; i += 1) closed.push(cycleForMonth(addMonths(open.close, -i), statementDay, dueDay));
  return { open, closed };
}

export type StatementStatus = "clear" | "paid" | "due" | "partial" | "missed";

/** Where a statement stands, given what was paid between its date and now/the due date. */
export function statementStatus(
  statementBalance: number,
  paidSinceClose: number,
  due: Date,
  now: Date,
): { status: StatementStatus; remaining: number; daysToDue: number } {
  const remaining = Math.max(0, round2(statementBalance - paidSinceClose));
  const daysToDue = differenceInCalendarDays(due, startOfDay(now));
  if (statementBalance <= 0.004) return { status: "clear", remaining: 0, daysToDue };
  if (remaining <= 0.004) return { status: "paid", remaining: 0, daysToDue };
  if (daysToDue >= 0) return { status: "due", remaining, daysToDue };
  return { status: paidSinceClose > 0 ? "partial" : "missed", remaining, daysToDue };
}

/** Share of the limit in use; null without a usable limit. */
export function utilisation(balance: number, limit: number | null) {
  if (!limit || limit <= 0) return null;
  return Math.max(0, balance) / limit;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/* ── Loader ───────────────────────────────────────────────────────────────── */

export interface StatementRow {
  start: string;
  close: string;
  due: string;
  label: string;
  opening: number;
  spend: number;
  payments: number;
  refunds: number;
  statementBalance: number;
  paidSinceClose: number;
  utilisation: number | null;
  status: StatementStatus;
  remaining: number;
  daysToDue: number;
}

export interface OpenCycle {
  start: string;
  close: string;
  due: string;
  spend: number;
  credits: number;
  balance: number;
  utilisation: number | null;
  daysLeft: number;
  length: number;
}

type CardAccount = Pick<
  Account,
  "id" | "type" | "openingBalance" | "creditLimit" | "statementDay" | "dueDay" | "createdAt"
>;
type CardTxn = HistoryTxn & { id: string };

const TREND_DAYS = 180;
const STATEMENTS = 12;

function sumIn(txns: CardTxn[], from: Date, to: Date, pick: (t: CardTxn) => boolean) {
  let total = 0;
  for (const t of txns) {
    if (t.occurredAt < from || t.occurredAt > to) continue;
    if (pick(t)) total += Number(t.amount);
  }
  return round2(total);
}

export function buildCardReport(account: CardAccount, txns: CardTxn[], now = new Date()) {
  const limit = account.creditLimit ? Number(account.creditLimit) : null;
  const isCharge = (t: CardTxn) => t.type === "EXPENSE" && t.accountId === account.id;
  const isPayment = (t: CardTxn) => t.type === "CREDIT_PAYMENT" && t.toAccountId === account.id;
  const isRefund = (t: CardTxn) => t.type === "INCOME" && t.accountId === account.id;
  const isCredit = (t: CardTxn) => isPayment(t) || isRefund(t);

  const sorted = [...txns].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());
  const firstActivity = sorted[0]?.occurredAt ?? account.createdAt;
  const balanceAt = (cutoffs: Date[]) =>
    balancesAtCutoffs([account], sorted, cutoffs).map((m) => (m.get(account.id) ?? ZERO).toNumber());

  /* Cycles */
  let current: OpenCycle | null = null;
  let statements: StatementRow[] = [];
  if (account.statementDay && account.dueDay) {
    const { open, closed } = cycleWindows(account.statementDay, account.dueDay, now, STATEMENTS);
    // Skip cycles that ended before the card had any activity.
    const relevant = closed.filter(
      (c) => endOfDay(c.close) >= startOfDay(firstActivity) || Number(account.openingBalance) > 0,
    );
    const closeBalances = balanceAt(relevant.map((c) => endOfDay(c.close)).reverse()).reverse();
    const openingBalances = balanceAt(relevant.map((c) => endOfDay(subDays(c.start, 1))).reverse()).reverse();

    statements = relevant.map((c, i) => {
      const statementBalance = round2(closeBalances[i]);
      const paidSinceClose = sumIn(
        sorted,
        addDays(startOfDay(c.close), 1),
        endOfDay(c.due < now ? c.due : now),
        isCredit,
      );
      const state = statementStatus(statementBalance, paidSinceClose, c.due, now);
      return {
        start: c.start.toISOString(),
        close: c.close.toISOString(),
        due: c.due.toISOString(),
        label: format(c.close, "MMM yyyy"),
        opening: round2(openingBalances[i]),
        spend: sumIn(sorted, c.start, endOfDay(c.close), isCharge),
        payments: sumIn(sorted, c.start, endOfDay(c.close), isPayment),
        refunds: sumIn(sorted, c.start, endOfDay(c.close), isRefund),
        statementBalance,
        paidSinceClose,
        utilisation: utilisation(statementBalance, limit),
        ...state,
      };
    });

    const [balanceNow] = balanceAt([endOfDay(now)]);
    current = {
      start: open.start.toISOString(),
      close: open.close.toISOString(),
      due: open.due.toISOString(),
      spend: sumIn(sorted, open.start, endOfDay(now), isCharge),
      credits: sumIn(sorted, open.start, endOfDay(now), isCredit),
      balance: round2(balanceNow),
      utilisation: utilisation(balanceNow, limit),
      daysLeft: differenceInCalendarDays(open.close, startOfDay(now)),
      length: differenceInCalendarDays(open.close, open.start) + 1,
    };
  }

  /* Daily trend */
  const trendStart = startOfDay(
    new Date(Math.max(subDays(startOfDay(now), TREND_DAYS - 1).getTime(), startOfDay(firstActivity).getTime())),
  );
  const days: Date[] = [];
  for (let d = trendStart; d <= now; d = addDays(d, 1)) days.push(d);
  const dayBalances = balanceAt(days.map((d) => endOfDay(d)));
  const closeKeys = new Set(statements.map((s) => format(new Date(s.close), "yyyy-MM-dd")));
  const trend = days.map((d, i) => ({
    date: d.toISOString(),
    label: format(d, "MMM d"),
    balance: round2(dayBalances[i]),
    utilisation: utilisation(dayBalances[i], limit),
    statement: closeKeys.has(format(d, "yyyy-MM-dd")),
  }));

  const rates = trend.map((p) => p.utilisation).filter((v): v is number => v != null);
  const peakIndex = rates.length ? rates.indexOf(Math.max(...rates)) : -1;
  const stats = rates.length
    ? {
        average: rates.reduce((a, b) => a + b, 0) / rates.length,
        peak: rates[peakIndex],
        peakDate: trend.filter((p) => p.utilisation != null)[peakIndex]?.date ?? null,
        daysOver30: rates.filter((r) => r > 0.3).length,
        days: rates.length,
      }
    : null;

  return {
    limit,
    statementDay: account.statementDay,
    dueDay: account.dueDay,
    current,
    statements,
    trend,
    stats,
  };
}

export async function loadCardReport(accountId: string, now = new Date()) {
  const [account, txns] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId } }),
    cardTransactions(accountId, now),
  ]);
  if (!account || account.type !== "CREDIT") return null;
  return buildCardReport(account, txns, now);
}

/** Everything that moved a card up to today, for `buildCardReport`. */
export function cardTransactions(accountId: string, now: Date) {
  return prisma.transaction.findMany({
    where: {
      occurredAt: { lte: endOfDay(now) },
      OR: [{ accountId }, { fromAccountId: accountId }, { toAccountId: accountId }],
    },
    select: {
      id: true,
      type: true,
      amount: true,
      accountId: true,
      fromAccountId: true,
      toAccountId: true,
      occurredAt: true,
    },
    orderBy: { occurredAt: "asc" },
  });
}

export type CardReport = ReturnType<typeof buildCardReport>;
