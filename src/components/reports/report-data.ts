import { startOfWeek } from "date-fns";
import { eachFinanceDay, eachFinanceMonth, financeDayKey, financeMonthKey } from "@/lib/finance/dates";

/* ── Shapes returned by the report endpoints ─────────────────────────────── */

export type BudgetStatus = "HEALTHY" | "NEAR_LIMIT" | "OVER_BUDGET";

export interface ReportData {
  range: { kind: string; from: string; to: string; label: string };
  totals: { income: string; expense: string; net: string; savingsRate: number };
  series: Array<{ date: string; income: number; expense: number; net: number }>;
  categoryBreakdown: Array<{ categoryId: string; name: string; color: string | null; amount: number; share: number }>;
  accountPerformance: Array<{ id: string; name: string; type: string; income: number; expense: number; net: number }>;
  budgets: Array<{
    id: string;
    name: string;
    period: string;
    category: string;
    allocated: string;
    spent: string;
    remaining: string;
    usage: number;
    status: BudgetStatus;
  }>;
}

export interface PeriodSnapshot {
  label: string;
  from: string;
  to: string;
  income: string;
  expense: string;
  net: string;
  savingsRate: number;
  categories: Array<{ name: string; amount: number }>;
}

export interface ComparisonData {
  current: PeriodSnapshot;
  previous: PeriodSnapshot;
}

export type CashflowNodeType = "income" | "hub" | "expense" | "debt" | "investment" | "savings";

export interface CashflowData {
  range: { kind: string; from: string; to: string; label: string };
  summary: { income: number; expenses: number; debt: number; investments: number; retained: number };
  nodes: Array<{ name: string; type: CashflowNodeType; color: string }>;
  links: Array<{ source: number; target: number; value: number; color: string }>;
}

export interface NetWorthPoint {
  date: string;
  dateRaw: string;
  assets: number;
  liabilities: number;
  investments: number;
  netWorth: number;
  filtered: number;
  /** How the investment part was valued: live today, a recorded snapshot, or an estimate. */
  investmentsSource?: "live" | "snapshot" | "estimate";
}

export interface AccountHistory {
  series: Array<Record<string, unknown> & { date: string; total: number }>;
  accounts: Array<{ id: string; name: string; type?: string }>;
}

export type HistoryKind = "WEEK" | "MONTH" | "YEAR" | "CUSTOM";

/* ── The money buckets every report shares ───────────────────────────────── */

/** One colour per destination, used by the waffle, the bridge and the flow map. */
export const BUCKET = {
  income: { label: "Income", color: "hsl(var(--positive-fill))" },
  spent: { label: "Spent", color: "hsl(var(--negative-fill))" },
  debt: { label: "Debt paid", color: "hsl(var(--caution-fill))" },
  invested: { label: "Invested", color: "hsl(var(--viz-1))" },
  kept: { label: "Kept", color: "hsl(var(--viz-5))" },
} as const;

/** A savings rate of a fifth of income is the usual healthy line. */
export const SAVINGS_TARGET = 0.2;

/* ── Periods ─────────────────────────────────────────────────────────────── */

export interface Period {
  /** Stable key for the day ("YYYY-MM-DD") or month ("YYYY-MM"). */
  key: string;
  label: string;
  income: number;
  expense: number;
  net: number;
  /** False for days and months after today. */
  past: boolean;
}

/**
 * Pairs each series point with its calendar key. The summary endpoint returns
 * one point per day for short ranges and one per month for long ones, always
 * covering the whole range, so the keys can be rebuilt from the range itself.
 */
export function periodsOf(data: ReportData): { periods: Period[]; daily: boolean } {
  const from = new Date(data.range.from);
  const to = new Date(data.range.to);
  const days = eachFinanceDay(from, to);
  const daily = days.length === data.series.length;
  const keys = daily ? days.map(financeDayKey) : eachFinanceMonth(from, to).map(financeMonthKey);
  const today = daily ? financeDayKey(new Date()) : financeMonthKey(new Date());
  const periods = data.series.map((p, i) => {
    const key = keys[i] ?? `${i}`;
    return { key, label: p.date, income: p.income, expense: p.expense, net: p.net, past: key <= today };
  });
  return { periods, daily };
}

/** Count of points in a W/M/Y history that are today or earlier. A chosen range already stops at today. */
export function elapsedPoints(kind: HistoryKind, total: number, now = new Date()) {
  if (kind === "CUSTOM") return total;
  let index: number;
  if (kind === "WEEK") {
    const monday = startOfWeek(now, { weekStartsOn: 1 });
    index = Math.floor((now.getTime() - monday.getTime()) / 86_400_000);
  } else if (kind === "MONTH") {
    index = now.getDate() - 1;
  } else {
    index = now.getMonth();
  }
  return Math.max(1, Math.min(total, index + 1));
}

/* ── Small maths ─────────────────────────────────────────────────────────── */

export const num = (value: string | number | null | undefined) => {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export function changeOf(current: number, previous: number) {
  const delta = current - previous;
  const pct = previous !== 0 ? delta / Math.abs(previous) : current === 0 ? 0 : null;
  return { delta, pct };
}

export function percent(value: number, digits = 0) {
  if (!Number.isFinite(value)) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}

/** "+12%" or "−8%"; percentage points for rates. */
export function signedPercent(value: number | null, digits = 0) {
  if (value == null || !Number.isFinite(value)) return "new";
  const v = Math.round(value * 100 * 10 ** digits) / 10 ** digits;
  if (v === 0) return "0%";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}%`;
}

export function signedPoints(value: number) {
  const v = Math.round(value * 1000) / 10;
  if (v === 0) return "0 pts";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} pts`;
}
