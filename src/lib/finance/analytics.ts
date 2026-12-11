import { prisma } from "@/lib/prisma";
import { add, sub, toMoney, ZERO, type Money } from "@/lib/money";
import {
  eachFinanceDay,
  eachFinanceMonth,
  financeDayKey,
  financeDayLabel,
  financeMonthKey,
  financeMonthLabel,
  type DateRange,
} from "./dates";
import { readDueLinks, type DueLinks } from "./due-links";

export interface SeriesPoint {
  date: string; // ISO date or month label
  income: number;
  expense: number;
  net: number;
}

export interface CategoryShare {
  categoryId: string;
  name: string;
  color: string | null;
  amount: number;
  share: number;
}

export interface AccountShare {
  accountId: string;
  name: string;
  type: string;
  amount: number;
  share: number;
}

/* ── The income/spending rule every total shares ─────────────────────────── */

export interface FlowRow {
  id?: string;
  type: string;
  amount: unknown;
  account?: { type: string } | null;
  trade?: unknown;
}

/**
 * Whether a transaction counts as income, spending, or neither:
 *   • investment buys/sales/payouts (trade-linked) are neither;
 *   • money lent to or borrowed from someone, and its repayment, is neither;
 *   • income landing on a credit card is a refund, not income;
 *   • transfers and card/loan payments only move money between your accounts.
 */
export function flowOf(t: FlowRow, dueLinks?: DueLinks): "income" | "expense" | null {
  if (t.trade) return null;
  if (t.id && dueLinks?.has(t.id)) return null;
  if (t.type === "INCOME" && t.account?.type !== "CREDIT") return "income";
  if (t.type === "EXPENSE") return "expense";
  return null;
}

/** Income, spending, net and savings rate (net ÷ income; 0 when there's no income). */
export function summariseFlows(rows: FlowRow[], dueLinks?: DueLinks) {
  let income = ZERO;
  let expense = ZERO;
  for (const t of rows) {
    const flow = flowOf(t, dueLinks);
    if (flow === "income") income = add(income, t.amount as Money);
    else if (flow === "expense") expense = add(expense, t.amount as Money);
  }
  return {
    income,
    expense,
    net: sub(income, expense) as Money,
    savingsRate: income.isZero() ? 0 : sub(income, expense).div(income).toNumber(),
  };
}

export async function totalsForRange(range: DateRange) {
  const [txns, dueLinks] = await Promise.all([
    prisma.transaction.findMany({
      where: { occurredAt: { gte: range.from, lte: range.to } },
      select: { id: true, type: true, amount: true, account: { select: { type: true } }, trade: { select: { id: true } } },
    }),
    readDueLinks(),
  ]);
  return summariseFlows(txns, dueLinks);
}

export async function incomeExpenseSeries(range: DateRange): Promise<SeriesPoint[]> {
  const [rows, dueLinks] = await Promise.all([
    prisma.transaction.findMany({
      where: { occurredAt: { gte: range.from, lte: range.to } },
      select: { id: true, type: true, amount: true, occurredAt: true, account: { select: { type: true } }, trade: { select: { id: true } } },
      orderBy: { occurredAt: "asc" },
    }),
    readDueLinks(),
  ]);
  const txns = rows.filter((t) => !dueLinks.has(t.id));

  const useDaily = range.kind === "WEEK" || range.kind === "MONTH" || (range.kind === "CUSTOM" && diffDays(range.from, range.to) <= 45);

  if (useDaily) {
    const days = eachFinanceDay(range.from, range.to);
    const byDay = sumTransactionsByKey(txns, financeDayKey);
    return days.map((d) => {
      const point = byDay.get(financeDayKey(d)) ?? { income: 0, expense: 0 };
      const income = point.income;
      const expense = point.expense;
      return {
        date: financeDayLabel(d),
        income: round(income),
        expense: round(expense),
        net: round(income - expense),
      };
    });
  }

  const months = eachFinanceMonth(range.from, range.to);
  const byMonth = sumTransactionsByKey(txns, financeMonthKey);
  return months.map((m) => {
    const point = byMonth.get(financeMonthKey(m)) ?? { income: 0, expense: 0 };
    const income = point.income;
    const expense = point.expense;
    return {
      date: financeMonthLabel(m),
      income: round(income),
      expense: round(expense),
      net: round(income - expense),
    };
  });
}

function sumTransactionsByKey(
  txns: Array<{
    type: string;
    amount: unknown;
    occurredAt: Date;
    account: { type: string } | null;
    trade: { id: string } | null;
  }>,
  getKey: (date: Date) => string
) {
  return txns.reduce<Map<string, { income: number; expense: number }>>((acc, t) => {
    const flow = flowOf(t);
    if (!flow) return acc;
    const key = getKey(t.occurredAt);
    const point = acc.get(key) ?? { income: 0, expense: 0 };
    point[flow] += Number(t.amount);
    acc.set(key, point);
    return acc;
  }, new Map());
}

export async function categoryBreakdown(range: DateRange): Promise<CategoryShare[]> {
  const [txns, dueLinks] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        type: "EXPENSE",
        occurredAt: { gte: range.from, lte: range.to },
        categoryId: { not: null },
        trade: null,
      },
      select: { id: true, amount: true, category: true, categoryId: true },
    }),
    readDueLinks(),
  ]);
  const totals = new Map<string, { name: string; color: string | null; amount: number }>();
  for (const t of txns) {
    if (!t.categoryId || !t.category || dueLinks.has(t.id)) continue;
    const prev = totals.get(t.categoryId) ?? {
      name: t.category.name,
      color: t.category.color,
      amount: 0,
    };
    prev.amount += Number(t.amount);
    totals.set(t.categoryId, prev);
  }
  const total = Array.from(totals.values()).reduce((a, b) => a + b.amount, 0);
  return Array.from(totals.entries())
    .map(([categoryId, v]) => ({
      categoryId,
      name: v.name,
      color: v.color,
      amount: round(v.amount),
      share: total === 0 ? 0 : v.amount / total,
    }))
    .sort((a, b) => b.amount - a.amount);
}

export async function accountDistribution(): Promise<AccountShare[]> {
  const accounts = await prisma.account.findMany({ where: { archived: false } });
  const txns = await prisma.transaction.findMany({
    select: {
      type: true,
      amount: true,
      accountId: true,
      fromAccountId: true,
      toAccountId: true,
    },
  });

  const balances = accounts.map((a) => {
    let bal = toMoney(a.openingBalance);
    for (const t of txns) {
      const amt = toMoney(t.amount);
      if (a.type === "SAVINGS" || a.type === "CASH" || a.type === "INVESTMENT") {
        if (t.type === "INCOME" && t.accountId === a.id) bal = bal.plus(amt);
        if (t.type === "EXPENSE" && t.accountId === a.id) bal = bal.minus(amt);
        if (t.type === "TRANSFER" && t.fromAccountId === a.id) bal = bal.minus(amt);
        if (t.type === "TRANSFER" && t.toAccountId === a.id) bal = bal.plus(amt);
        if ((t.type === "CREDIT_PAYMENT" || t.type === "LOAN_PAYMENT") && t.fromAccountId === a.id)
          bal = bal.minus(amt);
      } else if (a.type === "CREDIT") {
        if (t.type === "EXPENSE" && t.accountId === a.id) bal = bal.plus(amt);
        if (t.type === "CREDIT_PAYMENT" && t.toAccountId === a.id) bal = bal.minus(amt);
        if (t.type === "INCOME" && t.accountId === a.id) bal = bal.minus(amt);
      } else if (a.type === "LOAN") {
        if (t.type === "LOAN_PAYMENT" && t.toAccountId === a.id) bal = bal.minus(amt);
      }
    }
    return { account: a, balance: bal.toNumber() };
  });

  // Distribution shows where assets sit (positive only)
  const assets = balances.filter(({ account, balance }) =>
    (["SAVINGS", "CASH", "INVESTMENT"].includes(account.type) && balance > 0) ||
    (["CREDIT", "LOAN"].includes(account.type) && balance < 0)
  );
  const total = assets.reduce((a, b) => a + Math.abs(b.balance), 0);
  return assets
    .map(({ account, balance }) => ({
      accountId: account.id,
      name: account.name,
      type: account.type,
      amount: round(Math.abs(balance)),
      share: total === 0 ? 0 : Math.abs(balance) / total,
    }))
    .sort((a, b) => b.amount - a.amount);
}

function round(n: number, dp = 2) {
  return Math.round(n * 10 ** dp) / 10 ** dp;
}

function diffDays(a: Date, b: Date) {
  return Math.floor((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}
