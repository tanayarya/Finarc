import { prisma } from "@/lib/prisma";
import { add, sub, ZERO, type Money } from "@/lib/money";
import {
  eachFinanceDay,
  eachFinanceMonth,
  financeDayKey,
  financeDayLabel,
  financeMonthKey,
  financeMonthLabel,
  type DateRange,
} from "./dates";
import { loadRefs, type SharedReads } from "@/lib/services/record-refs";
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

/* ── Reading a range once, then summing it in different ways ─────────────── */

/** Every transaction in a range with what the totals, series and breakdowns need, oldest first. */
export async function loadFlows(range: Pick<DateRange, "from" | "to">, shared: Partial<SharedReads> = {}) {
  const where = { occurredAt: { gte: range.from, lte: range.to } };
  // Prisma would read each relation in a further trip of its own; asking for them together takes one.
  const [txns, refs, trades, dueLinks] = await Promise.all([
    prisma.transaction.findMany({
      where,
      select: { id: true, type: true, amount: true, occurredAt: true, accountId: true, categoryId: true },
      orderBy: { occurredAt: "asc" },
    }),
    shared.refs ?? loadRefs(),
    prisma.trade.findMany({ where: { transaction: where }, select: { id: true, transactionId: true } }),
    shared.dueLinks ?? readDueLinks(),
  ]);
  const tradeByTxn = new Map(trades.map((t) => [t.transactionId, { id: t.id }]));
  const rows = txns.map((t) => ({
    ...t,
    account: (t.accountId && refs.accounts.get(t.accountId)) || null,
    category: (t.categoryId && refs.categories.get(t.categoryId)) || null,
    trade: tradeByTxn.get(t.id) ?? null,
  }));
  return { rows, dueLinks };
}

export type LoadedFlow = Awaited<ReturnType<typeof loadFlows>>["rows"][number];

export function flowsIn(rows: LoadedFlow[], range: Pick<DateRange, "from" | "to">) {
  return rows.filter((t) => t.occurredAt >= range.from && t.occurredAt <= range.to);
}

/** Income and spending by day for short ranges, by month for long ones, covering the whole range. */
export function flowSeries(range: DateRange, rows: LoadedFlow[], dueLinks: DueLinks): SeriesPoint[] {
  const daily =
    range.kind === "WEEK" ||
    range.kind === "MONTH" ||
    (range.kind === "CUSTOM" && diffDays(range.from, range.to) <= 45);
  const keyOf = daily ? financeDayKey : financeMonthKey;
  const labelOf = daily ? financeDayLabel : financeMonthLabel;

  const sums = new Map<string, { income: number; expense: number }>();
  for (const t of rows) {
    const flow = flowOf(t, dueLinks);
    if (!flow) continue;
    const key = keyOf(t.occurredAt);
    const sum = sums.get(key) ?? { income: 0, expense: 0 };
    sum[flow] += Number(t.amount);
    sums.set(key, sum);
  }

  return (daily ? eachFinanceDay : eachFinanceMonth)(range.from, range.to).map((at) => {
    const { income, expense } = sums.get(keyOf(at)) ?? { income: 0, expense: 0 };
    return { date: labelOf(at), income: round(income), expense: round(expense), net: round(income - expense) };
  });
}

/** Spending by category, largest first. Spending without a category is left out. */
export function categoryShares(rows: LoadedFlow[], dueLinks: DueLinks): CategoryShare[] {
  const totals = new Map<string, { name: string; color: string | null; amount: number }>();
  for (const t of rows) {
    if (!t.categoryId || !t.category || flowOf(t, dueLinks) !== "expense") continue;
    const sum = totals.get(t.categoryId) ?? { name: t.category.name, color: t.category.color, amount: 0 };
    sum.amount += Number(t.amount);
    totals.set(t.categoryId, sum);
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

export async function totalsForRange(range: DateRange) {
  const { rows, dueLinks } = await loadFlows(range);
  return summariseFlows(rows, dueLinks);
}

export async function categoryBreakdown(range: DateRange): Promise<CategoryShare[]> {
  const { rows, dueLinks } = await loadFlows(range);
  return categoryShares(rows, dueLinks);
}

function round(n: number, dp = 2) {
  return Math.round(n * 10 ** dp) / 10 ** dp;
}

function diffDays(a: Date, b: Date) {
  return Math.floor((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}
