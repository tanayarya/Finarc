import { differenceInCalendarDays, format } from "date-fns";
import type { DashboardData } from "@/hooks/use-data";

/** The one thing worth saying first, and the question that opens it up. */
export interface Briefing {
  /** Words and amounts apart, so amounts can stand out, or be hidden. */
  parts: Array<string | { amount: number }>;
  question: string;
  /** Somewhere to go instead, when there is nothing to ask about yet. */
  link?: { href: string; label: string };
}

type Facts = Pick<
  DashboardData,
  "summary" | "budgets" | "upcomingRecurring" | "creditObligations" | "accountDistribution"
>;

/** What comes first: money about to leave, then a budget that needs a look, then how the month is going. */
export function briefingFor(data: Facts, now: Date): Briefing {
  const due = [
    ...data.upcomingRecurring
      .filter((r) => r.type !== "INCOME" && Number(r.amount) > 0)
      .map((r) => ({ name: r.name, amount: Number(r.amount), days: differenceInCalendarDays(new Date(r.date), now) })),
    ...data.creditObligations
      .filter((c) => c.daysUntilDue != null && Number(c.balance) > 0)
      .map((c) => ({ name: c.name, amount: Number(c.balance), days: c.daysUntilDue as number })),
  ].sort((a, b) => a.days - b.days || b.amount - a.amount)[0];
  if (due && due.days <= 1) {
    const when = due.days < 0 ? "is overdue" : due.days === 0 ? "is due today" : "is due tomorrow";
    return {
      parts: [`${due.name} ${when}: `, { amount: due.amount }, "."],
      question: "What's due next?",
    };
  }

  const over = data.budgets
    .filter((b) => b.status === "OVER_BUDGET")
    .sort((a, b) => Number(a.remaining) - Number(b.remaining))[0];
  if (over)
    return {
      parts: [`${over.name} is `, { amount: Math.abs(Number(over.remaining)) }, " over budget."],
      question: "Am I over budget?",
    };

  const near = data.budgets.filter((b) => b.status === "NEAR_LIMIT").sort((a, b) => b.usage - a.usage)[0];
  if (near)
    return {
      parts: [`${near.name} is nearly used up: `, { amount: Math.max(0, Number(near.remaining)) }, " left."],
      question: "Am I over budget?",
    };

  const month = { question: "How is this month going?" };
  const net = Number(data.summary.net);
  if (Number(data.summary.income) > 0 || Number(data.summary.expense) > 0)
    return net >= 0
      ? { parts: ["You've kept ", { amount: net }, " so far this month."], ...month }
      : { parts: ["You're ", { amount: -net }, " short so far this month."], ...month };

  return data.accountDistribution.length > 0
    ? { parts: ["Nothing recorded in ", format(now, "MMMM"), " yet."], ...month }
    : {
        parts: ["Add an account and I'll keep an eye on it."],
        question: "What can you help me with?",
        link: { href: "/accounts", label: "Add an account" },
      };
}

export interface SpendingClimb {
  /** One entry per day so far: that day's spending and the running total. */
  days: Array<{ date: Date; spent: number; total: number }>;
  total: number;
  /** Index of the heaviest day, or -1 when nothing was spent. */
  biggest: number;
}

/** This month's spending as a climb: each day stands on the ones before it. */
export function spendingClimb(series: Array<{ expense: number }>, now: Date): SpendingClimb {
  let total = 0;
  let biggest = -1;
  const days = series.slice(0, now.getDate()).map(({ expense }, i) => {
    const spent = Math.max(0, expense);
    total += spent;
    if (spent > 0 && (biggest < 0 || spent > series[biggest].expense)) biggest = i;
    return { date: new Date(now.getFullYear(), now.getMonth(), i + 1), spent, total };
  });
  return { days, total, biggest };
}
