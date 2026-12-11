import { addDays, differenceInCalendarDays, subDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { categoryBreakdown, totalsForRange } from "@/lib/finance/analytics";
import { computeAllBalances } from "@/lib/finance/balances";
import { computeBudgetProgress } from "@/lib/finance/budgets";
import { loadCardReport } from "@/lib/finance/card-cycles";
import { nextCreditDueDate } from "@/lib/finance/credit-cards";
import { rangeForKind, type DateRange } from "@/lib/finance/dates";
import { matchByName } from "@/lib/telegram/add-command";
import { formatDay, formatMoney, formatPercent } from "@/lib/telegram/api";

/**
 * Read-only bot replies (/today, /week, /month, /balance, /card, /budget, /dues)
 * and the Sunday summary. Every figure comes from the same functions the
 * dashboard uses, so the bot and the app always agree. No AI involved.
 */

async function periodReport(
  range: DateRange,
  title: string,
  currency: string,
  topCount: number,
) {
  const [totals, categories] = await Promise.all([
    totalsForRange(range),
    categoryBreakdown(range),
  ]);
  const money = (v: number | { toString(): string }) =>
    formatMoney(v, currency);
  const income = totals.income.toNumber();
  const spent = totals.expense.toNumber();
  const lines = [
    title,
    `Spent: ${money(spent)}`,
    `Income: ${money(income)}`,
    `Net: ${money(income - spent)}${income > 0 ? ` (saved ${formatPercent(totals.savingsRate)})` : ""}`,
  ];
  const top = categories.slice(0, topCount);
  if (top.length) {
    lines.push("", "Top spending:");
    for (const c of top)
      lines.push(`  ${c.name}: ${money(c.amount)} (${formatPercent(c.share)})`);
  } else if (spent === 0) {
    lines.push("", "Nothing spent yet.");
  }
  return lines.join("\n");
}

export function todayReport(currency: string) {
  const now = new Date();
  return periodReport(
    rangeForKind("CUSTOM", { from: now, to: now }),
    `Today, ${formatDay(now)}`,
    currency,
    3,
  );
}

export function weekReport(currency: string) {
  return periodReport(rangeForKind("WEEK"), "Last 7 days", currency, 5);
}

export async function monthReport(currency: string) {
  const range = rangeForKind("MONTH");
  const text = await periodReport(
    range,
    `This month (${formatDay(range.from)} – ${formatDay(range.to)})`,
    currency,
    5,
  );
  const daysLeft = Math.max(0, differenceInCalendarDays(range.to, new Date()));
  return `${text}\n\n${daysLeft} day${daysLeft === 1 ? "" : "s"} left in the month.`;
}

const GROUPS = [
  { title: "Bank and cash", types: ["SAVINGS", "CASH"] },
  { title: "Investment accounts", types: ["INVESTMENT"] },
  { title: "Credit cards (owed)", types: ["CREDIT"] },
  { title: "Loans (owed)", types: ["LOAN"] },
] as const;

export async function balanceReport(currency: string, query: string | null) {
  const balances = await computeAllBalances();
  const money = (v: number | { toString(): string }) =>
    formatMoney(v, currency);

  if (query) {
    const { match, ambiguous } = matchByName(
      balances.map((b) => ({ ...b, name: b.account.name })),
      query,
    );
    if (!match) {
      return ambiguous.length
        ? `"${query}" matches ${ambiguous.map((a) => a.name).join(", ")}. Add a bit more of the name.`
        : `No account matches "${query}". Send /balance to see them all.`;
    }
    const { account, balance } = match;
    const lines = [`${account.name}: ${money(balance)}`];
    if (account.type === "CREDIT") {
      lines[0] = `${account.name}: ${money(balance)} owed`;
      if (account.creditLimit)
        lines.push(
          `Available: ${money(Number(account.creditLimit) - balance.toNumber())}`,
        );
    }
    if (account.type === "LOAN")
      lines[0] = `${account.name}: ${money(balance)} left to repay`;
    return lines.join("\n");
  }

  if (!balances.length) return "No accounts yet. Add one in the app.";
  const sections: string[] = [];
  for (const group of GROUPS) {
    const rows = balances.filter((b) =>
      (group.types as readonly string[]).includes(b.account.type),
    );
    if (!rows.length) continue;
    const total = rows.reduce((sum, b) => sum + b.balance.toNumber(), 0);
    sections.push(
      [
        `${group.title}: ${money(total)}`,
        ...rows.map((b) => `  ${b.account.name}: ${money(b.balance)}`),
      ].join("\n"),
    );
  }
  return sections.join("\n\n");
}

const STATUS_TEXT = {
  clear: "nothing to pay",
  paid: "paid",
  due: "due",
  partial: "part paid, overdue",
  missed: "not paid, overdue",
} as const;

export async function cardReport(currency: string, query: string | null) {
  const money = (v: number) => formatMoney(v, currency);
  let cards = await prisma.account.findMany({
    where: { archived: false, type: "CREDIT" },
    orderBy: { createdAt: "asc" },
  });
  if (!cards.length) return "No credit cards yet. Add one in the app.";
  if (query) {
    const { match, ambiguous } = matchByName(cards, query);
    if (!match) {
      return ambiguous.length
        ? `"${query}" matches ${ambiguous.map((a) => a.name).join(", ")}. Add a bit more of the name.`
        : `No card matches "${query}". Cards: ${cards.map((c) => c.name).join(", ")}`;
    }
    cards = [match];
  }

  const now = new Date();
  const blocks: string[] = [];
  for (const card of cards) {
    const report = await loadCardReport(card.id, now);
    if (!report) continue;
    const lines = [card.name];
    const owed = report.current?.balance ?? report.trend.at(-1)?.balance ?? 0;
    const limitText = report.limit
      ? ` of ${money(report.limit)} (${formatPercent(Math.max(0, owed) / report.limit)} used)`
      : "";
    lines.push(`Owed now: ${money(owed)}${limitText}`);

    const last = report.statements[0];
    if (last) {
      const due = new Date(last.due);
      lines.push(
        `Last statement (${formatDay(new Date(last.close))}): ${money(last.statementBalance)}`,
      );
      if (last.status === "due") {
        const when =
          last.daysToDue === 0
            ? "today"
            : `in ${last.daysToDue} day${last.daysToDue === 1 ? "" : "s"}`;
        lines.push(
          `To pay: ${money(last.remaining)} by ${formatDay(due)} (${when})`,
        );
      } else if (last.status === "partial" || last.status === "missed") {
        lines.push(
          `To pay: ${money(last.remaining)}, was due ${formatDay(due)} (${STATUS_TEXT[last.status]})`,
        );
      } else {
        lines.push(`Status: ${STATUS_TEXT[last.status]}`);
      }
    }
    if (report.current) {
      const close = new Date(report.current.close);
      lines.push(
        `This cycle: ${money(report.current.spend)} spent, closes ${formatDay(close)} (${report.current.daysLeft} day${report.current.daysLeft === 1 ? "" : "s"})`,
      );
    } else {
      lines.push(
        "Set the statement and due day on this card in the app to see statements.",
      );
    }
    blocks.push(lines.join("\n"));
  }
  return blocks.join("\n\n");
}

export async function budgetReport(currency: string) {
  const money = (v: number | { toString(): string }) =>
    formatMoney(v, currency);
  const progress = await computeBudgetProgress();
  if (!progress.length) return "No budgets yet. Add one in the app.";
  const order = { OVER_BUDGET: 0, NEAR_LIMIT: 1, HEALTHY: 2 } as const;
  const rows = [...progress].sort(
    (a, b) => order[a.status] - order[b.status] || b.usage - a.usage,
  );
  const lines = ["Budgets"];
  for (const b of rows) {
    const flag =
      b.status === "OVER_BUDGET"
        ? " ⚠ over"
        : b.status === "NEAR_LIMIT"
          ? " ⚠ near limit"
          : "";
    const left = b.remaining.isNegative()
      ? `${money(b.remaining.abs())} over`
      : `${money(b.remaining)} left`;
    lines.push(
      `${b.budget.name}${flag}\n  ${money(b.spent)} of ${money(b.allocated)} (${formatPercent(b.usage)}) · ${left}`,
    );
  }
  return lines.join("\n");
}

export async function duesReport(currency: string) {
  const money = (v: number) => formatMoney(v, currency);
  const dues = await prisma.due.findMany({
    where: { status: { in: ["PENDING", "PARTIAL"] } },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
  });
  if (!dues.length) return "No open dues. Nobody owes you and you owe nobody.";
  const left = (d: (typeof dues)[number]) =>
    Number(d.amount) - Number(d.amountSettled);
  const block = (type: "RECEIVABLE" | "PAYABLE", title: string) => {
    const rows = dues.filter((d) => d.type === type);
    if (!rows.length) return null;
    const total = rows.reduce((sum, d) => sum + left(d), 0);
    return [
      `${title}: ${money(total)}`,
      ...rows.map((d) => {
        const due = d.dueDate ? `, due ${formatDay(d.dueDate)}` : "";
        const note = d.description ? ` (${d.description})` : "";
        return `  ${d.personName}: ${money(left(d))}${note}${due}`;
      }),
    ].join("\n");
  };
  return [block("RECEIVABLE", "Owed to you"), block("PAYABLE", "You owe")]
    .filter(Boolean)
    .join("\n\n");
}

/** The Sunday message: last week against the week before, budgets, and what's due next. */
export async function weeklySummary(currency: string) {
  const money = (v: number | { toString(): string }) =>
    formatMoney(v, currency);
  const week = rangeForKind("WEEK");
  const before: DateRange = {
    ...week,
    from: subDays(week.from, 7),
    to: subDays(week.to, 7),
  };
  const [now, prev, categories, progress] = await Promise.all([
    totalsForRange(week),
    totalsForRange(before),
    categoryBreakdown(week),
    computeBudgetProgress(),
  ]);

  const spent = now.expense.toNumber();
  const prevSpent = prev.expense.toNumber();
  const change =
    prevSpent > 0
      ? ` (${spent >= prevSpent ? "+" : "−"}${formatPercent(Math.abs(spent - prevSpent) / prevSpent)} vs the week before)`
      : "";
  const lines = [
    `Your week, ${formatDay(week.from)} – ${formatDay(week.to)}`,
    `Spent: ${money(spent)}${change}`,
    `Income: ${money(now.income)}`,
  ];
  if (categories.length) {
    lines.push("", "Most went on:");
    for (const c of categories.slice(0, 3))
      lines.push(`  ${c.name}: ${money(c.amount)}`);
  }

  const tight = progress.filter((b) => b.status !== "HEALTHY");
  if (tight.length) {
    lines.push("", "Budgets to watch:");
    for (const b of tight)
      lines.push(`  ${b.budget.name}: ${formatPercent(b.usage)} used`);
  }

  // Coming up in the next 7 days: recurring payments and card bills.
  const horizon = addDays(new Date(), 7);
  const [rules, cards] = await Promise.all([
    prisma.recurringRule.findMany({
      where: {
        status: "ACTIVE",
        nextRunDate: { lte: horizon },
        type: { not: "INCOME" },
      },
      orderBy: { nextRunDate: "asc" },
    }),
    prisma.account.findMany({
      where: { archived: false, type: "CREDIT", dueDay: { not: null } },
    }),
  ]);
  const upcoming: string[] = rules.map(
    (r) => `  ${formatDay(r.nextRunDate)}: ${r.name} ${money(r.amount)}`,
  );
  for (const card of cards) {
    const due = nextCreditDueDate(card.dueDay!);
    if (due > horizon) continue;
    const report = await loadCardReport(card.id);
    const statement = report?.statements.find((s) => s.status === "due");
    if (statement && statement.remaining > 0)
      upcoming.push(
        `  ${formatDay(due)}: ${card.name} bill ${money(statement.remaining)}`,
      );
  }
  if (upcoming.length) lines.push("", "Due this week:", ...upcoming);

  return lines.join("\n");
}
