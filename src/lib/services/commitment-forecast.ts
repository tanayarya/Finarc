import { addDays, subDays } from "date-fns";
import { Decimal } from "decimal.js";
import { DueStatus, DueType, TransactionType } from "@prisma/client";

import { computeAllBalances } from "@/lib/finance/balances";
import { nextCreditDueDate, computeCreditStatementPaymentAmount } from "@/lib/finance/credit-cards";
import { occurrencesBetween } from "@/lib/finance/recurring";
import { endOfFinanceDay, financeDayKey, startOfFinanceDay } from "@/lib/finance/dates";
import { readDueLinks } from "@/lib/finance/due-links";
import { MONTH_DAYS, usualSpending } from "@/lib/finance/usual-spending";
import { toMoney, ZERO } from "@/lib/money";
import { prisma } from "@/lib/prisma";

const FORECAST_DAYS = 90;
const LIQUID_ACCOUNT_TYPES = new Set(["SAVINGS", "CASH"]);

export interface CommitmentForecast {
  horizonDays: number;
  liquidBalance: string;
  liquidAccountCount: number;
  next30Days: {
    inflow: string;
    outflow: string;
    net: string;
    projectedBalance: string;
  };
  /** Scheduled payments, dues and the next bill of each card. */
  monthlyKnownOutflow: string;
  /** Everyday spending and later card bills, at the usual pace. */
  monthlyUsualSpending: string;
  /** Months the cash lasts with both of those going out and nothing coming in. */
  runwayMonths: number | null;
}

export interface CommitmentEvent {
  date: string;
  delta: Decimal;
  name: string;
  kind: "recurring" | "card" | "due";
}

/** Dated cash movements already known for the next `FORECAST_DAYS`, oldest first. */
export async function collectCommitments() {
  const today = startOfFinanceDay(new Date());
  const horizonEnd = endOfFinanceDay(addDays(today, FORECAST_DAYS - 1));

  const [balances, rules, dues] = await Promise.all([
    computeAllBalances(),
    prisma.recurringRule.findMany({ where: { status: "ACTIVE" } }),
    prisma.due.findMany({
      where: {
        type: DueType.PAYABLE,
        status: { in: [DueStatus.PENDING, DueStatus.PARTIAL] },
        dueDate: { gte: today, lte: horizonEnd },
      },
    }),
  ]);

  const liquidBalances = balances.filter(({ account }) => LIQUID_ACCOUNT_TYPES.has(account.type));
  const liquidAccountIds = new Set(liquidBalances.map(({ account }) => account.id));
  const liquidBalance = liquidBalances.reduce((total, { balance }) => total.plus(Decimal.max(balance, ZERO)), ZERO);
  const events: CommitmentEvent[] = [];

  for (const rule of rules) {
    // Credit-card rules dynamically pay the statement amount. Forecast those
    // as card dues below instead of showing the rule's fixed placeholder value.
    if (rule.type === TransactionType.CREDIT_PAYMENT) continue;

    for (const date of occurrencesBetween(rule, today, horizonEnd)) {
      const delta = recurringDelta(rule.type, rule.amount, rule.accountId, rule.toAccountId, liquidAccountIds);
      if (delta.isZero()) continue;

      events.push({
        date: date.toISOString(),
        delta,
        name: rule.name,
        kind: "recurring",
      });
    }
  }

  const creditAccounts = balances
    .map(({ account }) => account)
    .filter((account) => account.type === "CREDIT" && account.dueDay);

  // Each card is its own read, so ask for them together rather than in turn.
  const bills = await Promise.all(
    creditAccounts
      .map((account) => ({ account, dueDate: nextCreditDueDate(account.dueDay!, today) }))
      .filter(({ dueDate }) => dueDate <= horizonEnd)
      .map(async (bill) => ({
        ...bill,
        amount: await computeCreditStatementPaymentAmount(bill.account.id, bill.dueDate),
      })),
  );
  for (const { account, dueDate, amount } of bills) {
    if (amount.lte(0)) continue;

    events.push({
      date: dueDate.toISOString(),
      delta: amount.negated(),
      name: account.name,
      kind: "card",
    });
  }

  for (const due of dues) {
    const remaining = toMoney(due.amount).minus(due.amountSettled);
    if (remaining.lte(0) || !due.dueDate) continue;

    events.push({
      date: due.dueDate.toISOString(),
      delta: remaining.negated(),
      name: due.personName,
      kind: "due",
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  return { today, horizonDays: FORECAST_DAYS, liquidBalances, liquidBalance, creditAccounts, events };
}

/** Longest window `typicalMonthly` looks back over, with a day to spare. */
export const USUAL_LOOKBACK_DAYS = 91;

/**
 * Read-only projection of cash movement: what is scheduled, plus spending at its
 * usual pace. Investment sale proceeds are left out. It shares its figures with
 * the "Balance ahead" forecast, so the two always agree.
 */
export async function getCommitmentForecast(): Promise<CommitmentForecast> {
  const now = new Date();
  const [{ today, horizonDays, liquidBalances, liquidBalance, creditAccounts, events }, rows, first, dueLinks] =
    await Promise.all([
      collectCommitments(),
      prisma.transaction.findMany({
        where: {
          type: { in: [TransactionType.EXPENSE, TransactionType.INCOME] },
          occurredAt: { gte: subDays(now, USUAL_LOOKBACK_DAYS), lte: endOfFinanceDay(now) },
        },
        select: {
          id: true,
          type: true,
          amount: true,
          accountId: true,
          occurredAt: true,
          recurringRuleId: true,
          trade: { select: { id: true } },
        },
      }),
      prisma.transaction.findFirst({ orderBy: { occurredAt: "asc" }, select: { occurredAt: true } }),
      readDueLinks(),
    ]);
  const { everydayMonthly, laterBills } = usualSpending({
    rows,
    dueLinks,
    liquidIds: new Set(liquidBalances.map(({ account }) => account.id)),
    cards: creditAccounts,
    firstTxn: first?.occurredAt ?? null,
    today,
    horizonDays,
    now,
  });
  const everydayPerDay = toMoney(everydayMonthly).div(30);

  let next30Inflow = ZERO;
  let next30Outflow = ZERO;
  let totalOutflow = ZERO;
  const thirtyDayEnd = endOfFinanceDay(addDays(today, 29));
  for (const event of events) {
    if (event.delta.isNegative()) totalOutflow = totalOutflow.plus(event.delta.abs());
    if (new Date(event.date) > thirtyDayEnd) continue;
    if (event.delta.isNegative()) next30Outflow = next30Outflow.plus(event.delta.abs());
    else next30Inflow = next30Inflow.plus(event.delta);
  }
  let laterBillsTotal = ZERO;
  for (const bill of laterBills) {
    laterBillsTotal = laterBillsTotal.minus(bill.amount);
    if (bill.date <= financeDayKey(thirtyDayEnd)) next30Outflow = next30Outflow.minus(bill.amount);
  }
  // Today's everyday spending has mostly happened already, so 29 days are left.
  next30Outflow = next30Outflow.plus(everydayPerDay.mul(29));

  const perMonth = (total: Decimal) => total.div(horizonDays).mul(MONTH_DAYS);
  const monthlyKnownOutflow = perMonth(totalOutflow).toDecimalPlaces(2);
  const monthlyUsualSpending = perMonth(laterBillsTotal).plus(everydayPerDay.mul(MONTH_DAYS)).toDecimalPlaces(2);
  const monthlyOutflow = monthlyKnownOutflow.plus(monthlyUsualSpending);
  const runwayMonths = monthlyOutflow.gt(0)
    ? liquidBalance.div(monthlyOutflow).toDecimalPlaces(1).toNumber()
    : null;
  const next30Net = next30Inflow.minus(next30Outflow);

  return {
    horizonDays,
    liquidBalance: liquidBalance.toFixed(2),
    liquidAccountCount: liquidBalances.length,
    next30Days: {
      inflow: next30Inflow.toFixed(2),
      outflow: next30Outflow.toFixed(2),
      net: next30Net.toFixed(2),
      projectedBalance: liquidBalance.plus(next30Net).toFixed(2),
    },
    monthlyKnownOutflow: monthlyKnownOutflow.toFixed(2),
    monthlyUsualSpending: monthlyUsualSpending.toFixed(2),
    runwayMonths,
  };
}

function recurringDelta(
  type: TransactionType,
  amount: Decimal,
  accountId: string | null,
  toAccountId: string | null,
  liquidAccountIds: Set<string>
) {
  const value = toMoney(amount);
  const accountIsLiquid = accountId ? liquidAccountIds.has(accountId) : false;
  const destinationIsLiquid = toAccountId ? liquidAccountIds.has(toAccountId) : false;

  if (type === TransactionType.INCOME) return accountIsLiquid ? value : ZERO;
  if (type === TransactionType.EXPENSE) return accountIsLiquid ? value.negated() : ZERO;
  if (type === TransactionType.LOAN_PAYMENT) return accountIsLiquid ? value.negated() : ZERO;
  if (type === TransactionType.TRANSFER) {
    if (accountIsLiquid === destinationIsLiquid) return ZERO;
    return accountIsLiquid ? value.negated() : value;
  }

  return ZERO;
}
