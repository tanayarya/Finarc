import { DueStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { loadRefs } from "@/lib/services/record-refs";
import { financeDayKey, financeMonthKey, financeMonthRange } from "@/lib/finance/dates";
import { occurrencesBetween } from "@/lib/finance/recurring";
import { buildCardReport, cardTransactions } from "@/lib/finance/card-cycles";
import { clampBillingDay, withBillingDay } from "@/lib/finance/credit-cards";
import { computeAccountBalance } from "@/lib/finance/balances";

/**
 * One month of money that is scheduled or owed: recurring rules (recorded and
 * still to come), credit card due dates with their statement amounts, card
 * statement dates, and dues with a due date.
 */

export type BillKind = "recurring" | "card" | "statement" | "due";
export type BillDirection = "out" | "in" | "move" | "none";
export type BillStatus =
  | "done" // recorded (recurring) or settled (due) or statement paid
  | "scheduled" // still to come
  | "pending" // its date has passed but it hasn't been recorded yet
  | "due" // card bill or due, not paid yet, date ahead
  | "overdue" // date passed, still unpaid
  | "partial" // date passed, part paid
  | "clear" // card statement with nothing to pay
  | "estimate" // card bill whose statement hasn't closed yet
  | "info"; // statement date

export interface BillEvent {
  id: string;
  /** Finance day key, YYYY-MM-DD. */
  date: string;
  kind: BillKind;
  direction: BillDirection;
  title: string;
  subtitle: string | null;
  amount: number | null;
  status: BillStatus;
  href: string | null;
}

export interface BillsCalendar {
  month: string;
  from: string;
  to: string;
  today: string;
  events: BillEvent[];
  totals: { out: number; in: number; outstanding: number; count: number };
}

const DONE: BillStatus[] = ["done", "clear", "info"];

/** Parse "YYYY-MM" (falls back to the current finance month). */
export function parseMonth(value: string | null | undefined, now = new Date()) {
  const match = value?.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    if (month >= 0 && month <= 11 && year >= 1970 && year <= 2200) return { year, month };
  }
  const [year, month] = financeMonthKey(now).split("-").map(Number);
  return { year, month: month - 1 };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

function directionOf(type: string): BillDirection {
  if (type === "INCOME") return "in";
  if (type === "EXPENSE" || type === "LOAN_PAYMENT") return "out";
  return "move";
}

export function summarise(events: BillEvent[]) {
  let out = 0;
  let inflow = 0;
  let outstanding = 0;
  for (const e of events) {
    if (e.amount == null) continue;
    if (e.direction === "out") {
      out += e.amount;
      if (!DONE.includes(e.status)) outstanding += e.amount;
    } else if (e.direction === "in") inflow += e.amount;
  }
  return {
    out: round2(out),
    in: round2(inflow),
    outstanding: round2(outstanding),
    count: events.filter((e) => e.kind !== "statement").length,
  };
}

export async function buildBillsCalendar(monthValue: string | null, now = new Date()): Promise<BillsCalendar> {
  const { year, month } = parseMonth(monthValue, now);
  const { from, to } = financeMonthRange(year, month);
  const todayKey = financeDayKey(now);
  const monthAnchor = new Date(year, month, 15);

  const [refs, rules, recorded, cards, dues] = await Promise.all([
    loadRefs(),
    prisma.recurringRule.findMany({ where: { status: "ACTIVE" } }),
    prisma.transaction.findMany({
      where: { recurringRuleId: { not: null }, occurredAt: { gte: from, lte: to } },
      select: {
        id: true,
        type: true,
        amount: true,
        occurredAt: true,
        description: true,
        recurringRule: { select: { name: true } },
        accountId: true,
        fromAccountId: true,
      },
    }),
    prisma.account.findMany({ where: { type: "CREDIT", archived: false, dueDay: { not: null } } }),
    prisma.due.findMany({
      where: { dueDate: { gte: from, lte: to } },
    }),
  ]);
  const accountName = (id: string | null) => (id ? refs.accounts.get(id)?.name : undefined);

  const events: BillEvent[] = [];

  /* Recurring: what was recorded this month, then what is still scheduled. */
  for (const t of recorded) {
    // Card payments show on the card's own due date below.
    if (t.type === "CREDIT_PAYMENT") continue;
    events.push({
      id: `tx-${t.id}`,
      date: financeDayKey(t.occurredAt),
      kind: "recurring",
      direction: directionOf(t.type),
      title: t.recurringRule?.name ?? t.description ?? "Recurring",
      subtitle: accountName(t.accountId) ?? accountName(t.fromAccountId) ?? null,
      amount: round2(Number(t.amount)),
      status: "done",
      href: "/transactions",
    });
  }
  for (const rule of rules) {
    if (rule.type === "CREDIT_PAYMENT") continue;
    for (const date of occurrencesBetween(rule, from, to)) {
      const key = financeDayKey(date);
      events.push({
        id: `rule-${rule.id}-${key}`,
        date: key,
        kind: "recurring",
        direction: directionOf(rule.type),
        title: rule.name,
        subtitle: [accountName(rule.accountId), rule.categoryId && refs.categories.get(rule.categoryId)?.name].filter(Boolean).join(" · ") || null,
        amount: round2(Number(rule.amount)),
        status: key < todayKey ? "pending" : "scheduled",
        href: "/recurring",
      });
    }
  }

  /* Credit cards: the bill due this month, and the statement date. */
  const autoPaid = new Set(
    rules.filter((r) => r.type === "CREDIT_PAYMENT" && r.toAccountId).map((r) => r.toAccountId!),
  );
  const cardData = await Promise.all(
    cards.map(async (card) => ({
      card,
      balance: card.statementDay ? null : (await computeAccountBalance(card.id)).toNumber(),
      report: card.statementDay ? buildCardReport(card, await cardTransactions(card.id, now), now) : null,
    })),
  );
  for (const { card, balance, report } of cardData) {
    const auto = autoPaid.has(card.id) ? "Auto-pay on" : null;
    if (balance !== null) {
      // Without a statement day only the due date is known; estimate from today's balance.
      const due = withBillingDay(monthAnchor, clampBillingDay(card.dueDay!));
      const key = financeDayKey(due);
      if (key < todayKey) continue;
      events.push({
        id: `card-${card.id}-${key}`,
        date: key,
        kind: "card",
        direction: "out",
        title: `${card.name} bill`,
        subtitle: ["Balance today", auto].filter(Boolean).join(" · "),
        amount: balance > 0 ? round2(balance) : null,
        status: balance > 0 ? "estimate" : "clear",
        href: `/accounts/${card.id}`,
      });
      continue;
    }

    if (!report) continue;
    for (const s of report.statements) {
      const dueKey = financeDayKey(new Date(s.due));
      const closeKey = financeDayKey(new Date(s.close));
      if (dueKey >= financeDayKey(from) && dueKey <= financeDayKey(to)) {
        const status: BillStatus =
          s.status === "paid" ? "done" : s.status === "missed" ? "overdue" : s.status === "clear" ? "clear" : s.status;
        events.push({
          id: `card-${card.id}-${dueKey}`,
          date: dueKey,
          kind: "card",
          direction: "out",
          title: `${card.name} bill`,
          subtitle: [`${s.label} statement`, auto].filter(Boolean).join(" · "),
          amount: s.statementBalance > 0 ? s.statementBalance : null,
          status,
          href: `/accounts/${card.id}`,
        });
      }
      if (closeKey >= financeDayKey(from) && closeKey <= financeDayKey(to)) {
        events.push({
          id: `stmt-${card.id}-${closeKey}`,
          date: closeKey,
          kind: "statement",
          direction: "none",
          title: `${card.name} statement`,
          subtitle: s.utilisation != null ? `${limitShare(s.utilisation)} of limit` : null,
          amount: s.statementBalance > 0 ? s.statementBalance : null,
          status: "info",
          href: `/accounts/${card.id}`,
        });
      }
    }
    // The open cycle: its statement date (and due date) may fall in this month.
    const c = report.current;
    if (c) {
      const closeKey = financeDayKey(new Date(c.close));
      const dueKey = financeDayKey(new Date(c.due));
      const inMonth = (k: string) => k >= financeDayKey(from) && k <= financeDayKey(to);
      if (inMonth(closeKey)) {
        events.push({
          id: `stmt-${card.id}-${closeKey}`,
          date: closeKey,
          kind: "statement",
          direction: "none",
          title: `${card.name} statement`,
          subtitle: c.utilisation != null ? `${limitShare(c.utilisation)} of limit so far` : "Balance so far",
          amount: c.balance > 0 ? c.balance : null,
          status: "info",
          href: `/accounts/${card.id}`,
        });
      }
      if (inMonth(dueKey)) {
        events.push({
          id: `card-${card.id}-${dueKey}`,
          date: dueKey,
          kind: "card",
          direction: "out",
          title: `${card.name} bill`,
          subtitle: ["Statement not out yet, balance so far", auto].filter(Boolean).join(" · "),
          amount: c.balance > 0 ? c.balance : null,
          status: c.balance > 0 ? "estimate" : "clear",
          href: `/accounts/${card.id}`,
        });
      }
    }
  }

  /* Dues with a due date this month. */
  for (const d of dues) {
    if (!d.dueDate) continue;
    const key = financeDayKey(d.dueDate);
    const remaining = round2(Number(d.amount) - Number(d.amountSettled));
    const settled = d.status === DueStatus.SETTLED || remaining <= 0;
    const receivable = d.type === "RECEIVABLE";
    events.push({
      id: `due-${d.id}`,
      date: key,
      kind: "due",
      direction: receivable ? "in" : "out",
      title: receivable ? `${d.personName} owes you` : `Pay ${d.personName}`,
      subtitle: [d.description, accountName(d.accountId)].filter(Boolean).join(" · ") || null,
      amount: settled ? round2(Number(d.amount)) : remaining,
      status: settled ? "done" : key < todayKey ? (Number(d.amountSettled) > 0 ? "partial" : "overdue") : "due",
      href: "/transactions?tab=dues",
    });
  }

  // De-duplicate (an open-cycle statement can also appear as a closed one on its close day),
  // and leave out card bills and statements with nothing on them: with many cards they
  // would bury the bills that matter.
  const unique = Array.from(new Map(events.map((e) => [e.id, e])).values()).filter(
    (e) => !((e.kind === "card" || e.kind === "statement") && !(e.amount && e.amount > 0)),
  );
  unique.sort((a, b) => a.date.localeCompare(b.date) || kindOrder(a.kind) - kindOrder(b.kind));

  return {
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    from: from.toISOString(),
    to: to.toISOString(),
    today: todayKey,
    events: unique,
    totals: summarise(unique),
  };
}

function limitShare(ratio: number) {
  const pct = ratio * 100;
  return pct > 0 && pct < 1 ? "Under 1%" : `${Math.round(pct)}%`;
}

function kindOrder(kind: BillKind) {
  return { card: 0, due: 1, recurring: 2, statement: 3 }[kind];
}
