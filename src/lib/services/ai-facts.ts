import { addDays, subMonths } from "date-fns";
import type { Prisma } from "@prisma/client";

import { evaluateAmountExpression } from "@/lib/amount-expression";
import { DEFAULT_CURRENCY } from "@/lib/currencies";
import { categoryShares, flowOf, flowsIn, loadFlows, summariseFlows, type LoadedFlow } from "@/lib/finance/analytics";
import { ASSET_CLASSES, getAssetClassLabel } from "@/lib/finance/asset-classes";
import { computeAccountBalance, computeNetWorth, touching } from "@/lib/finance/balances";
import { computeBudgetProgress } from "@/lib/finance/budgets";
import { computeCreditStatementPaymentAmount, nextCreditDueDate } from "@/lib/finance/credit-cards";
import {
  eachFinanceMonth,
  financeDayKey,
  financeMonthKey,
  financeMonthLabel,
  financeMonthRange,
  rangeForKind,
  type DateRange,
} from "@/lib/finance/dates";
import { readDueLinks, type DueLinks } from "@/lib/finance/due-links";
import { buildNetWorthHistory } from "@/lib/finance/history-reports";
import { upcomingRecurring } from "@/lib/finance/recurring";
import { formatCurrency } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import type { Tool } from "@/lib/services/ai-talk";
import { getCommitmentForecast } from "@/lib/services/commitment-forecast";
import { getPortfolioSummary } from "@/lib/services/investments";
import { loadRefs, withRefs, type Refs } from "@/lib/services/record-refs";

/**
 * What the assistant knows. The snapshot holds the figures most questions need,
 * already added up by the same code as the app's own pages; the tools reach any
 * other period. Everything here only reads.
 */

type Amount = { toString(): string } | number | null | undefined;
type Money = (value: Amount) => string;

const moneyIn = (currency: string): Money => (value) => formatCurrency(Number(value ?? 0), currency);
/** Without paise, for long lists where they only cost space. */
const wholeIn = (currency: string): Money => (value) =>
  formatCurrency(Number(value ?? 0), currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

/* ── The snapshot ─────────────────────────────────────────────────────── */

export async function buildSnapshot(shareDetails: boolean, now = new Date()): Promise<string> {
  const refsRead = loadRefs();
  const linksRead = readDueLinks();
  const shared = { refs: refsRead, dueLinks: linksRead };
  const month = rangeForKind("MONTH");
  const yearBack = { from: eachFinanceMonth(subMonths(now, 12), now)[0], to: month.to };

  const [settings, refs, netWorth, portfolio, budgets, { rows, dueLinks }, upcoming, runway, dues, sips, first] = await Promise.all([
    prisma.appSetting.findMany({ where: { key: { in: ["currency", "financialYearStart"] } } }),
    refsRead,
    computeNetWorth(),
    getPortfolioSummary({ captureSnapshot: false, includeHistory: false }),
    computeBudgetProgress(now, shared),
    loadFlows(yearBack, shared),
    upcomingRecurring(now, addDays(now, 30)),
    getCommitmentForecast(),
    prisma.due.findMany({ where: { status: { in: ["PENDING", "PARTIAL"] } }, orderBy: { dueDate: "asc" } }),
    prisma.recurringRule.findMany({ where: { status: "ACTIVE", sipHoldings: { some: {} } } }),
    prisma.transaction.findFirst({ orderBy: { occurredAt: "asc" }, select: { occurredAt: true } }),
  ]);
  // What each card asks for next: its last statement less what was paid since, not everything owed.
  const bills = new Map(
    await Promise.all(
      netWorth.byAccount.flatMap(({ accountId }) => {
        const dueDay = refs.accounts.get(accountId)?.type === "CREDIT" && refs.accounts.get(accountId)?.dueDay;
        if (!dueDay) return [];
        const due = nextCreditDueDate(dueDay, now);
        return [computeCreditStatementPaymentAmount(accountId, due).then((amount) => [accountId, { due, amount }] as const)];
      }),
    ),
  );
  const setting = new Map(settings.map((s) => [s.key, s.value]));
  const currency = setting.get("currency") ?? DEFAULT_CURRENCY;
  const money = moneyIn(currency);
  const whole = wholeIn(currency);
  const out: string[] = [];
  /** `columns` names the parts of each line once, instead of on every line. */
  const section = (title: string, lines: string[], columns?: string) => {
    if (lines.length > 0) out.push(`## ${title}`, ...(columns ? [`[${columns}]`] : []), ...lines, "");
  };

  out.push(
    `Today: ${new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "Asia/Kolkata" }).format(now)} (${financeDayKey(now)})`,
    `Currency: ${currency}. The financial year starts in month ${setting.get("financialYearStart") ?? 4}.`,
    first ? `Records start on ${financeDayKey(first.occurredAt)}; there is nothing before that.` : "Nothing is recorded yet.",
    "",
  );

  const value = portfolio.totalCurrentValue;
  section("Net worth", [
    `Net worth: ${money(netWorth.netWorth.plus(value))}`,
    `Owns: ${money(netWorth.totalAssets.plus(value))} (bank and cash ${money(netWorth.totalAssets)}, investments at current value ${money(value)})`,
    `Owes: ${money(netWorth.totalLiabilities)}`,
  ]);

  section(
    "Accounts",
    netWorth.byAccount.map(({ accountId, name, type, balance }) => {
      const account = refs.accounts.get(accountId);
      const bill = bills.get(accountId);
      const extra = [
        type === "CREDIT" && account?.creditLimit ? `limit ${money(account.creditLimit)}` : null,
        bill ? `next bill ${money(bill.amount)} due ${financeDayKey(bill.due)}` : null,
        type === "LOAN" && account?.loanPrincipal ? `borrowed ${money(account.loanPrincipal)}` : null,
        type === "LOAN" && account?.loanEndDate ? `ends ${financeDayKey(account.loanEndDate)}` : null,
      ].filter(Boolean);
      return `${name} | ${type.toLowerCase()} | ${money(balance)}${extra.length ? ` | ${extra.join(", ")}` : ""}`;
    }),
    "name | type | balance, or what is owed on a credit card or loan",
  );

  /* Cost, value and the difference, never mixed: the three are asked for apart. */
  const line = (name: string, invested: number, current: number) =>
    `${name} | ${money(invested)} | ${money(current)} | ${money(current - invested)} (${invested > 0 ? percent((current - invested) / invested) : "n/a"})`;
  const columns = "name | invested | current value | returns";
  const byClass = new Map<string, { invested: number; current: number }>();
  for (const h of portfolio.holdings) {
    const sum = byClass.get(h.assetClass) ?? { invested: 0, current: 0 };
    sum.invested += h.invested;
    sum.current += h.currentValue;
    byClass.set(h.assetClass, sum);
  }
  section(
    "Investments by class",
    [
      ...[...byClass].sort((a, b) => b[1].current - a[1].current).map(([cls, s]) => line(getAssetClassLabel(cls), s.invested, s.current)),
      ...(byClass.size > 0 ? [line("ALL INVESTMENTS", portfolio.totalInvested, value)] : []),
    ],
    columns,
  );
  section(
    "Each holding",
    [...portfolio.holdings]
      .sort((a, b) => b.currentValue - a.currentValue)
      .map((h) => {
        const extra = [
          h.interestRate ? `${h.interestRate}% interest` : null,
          h.incomeEarned > 0 ? `paid out ${money(h.incomeEarned)} interest or dividends` : null,
          h.maturityDate ? `matures ${h.maturityDate.slice(0, 10)}` : null,
        ].filter(Boolean);
        return `${line(h.name, h.invested, h.currentValue)} | ${getAssetClassLabel(h.assetClass)}${extra.length ? ` | ${extra.join(", ")}` : ""}`;
      }),
    `${columns} | class`,
  );
  section(
    "Running SIPs and deposits",
    sips.map((r) => `${r.name}: ${money(r.amount)} ${r.frequency.toLowerCase()}, next ${financeDayKey(r.nextRunDate)}`),
  );

  section(
    "Income and spending by month",
    eachFinanceMonth(yearBack.from, now).map((at) => {
      const [y, m] = financeMonthKey(at).split("-").map(Number);
      const sum = summariseFlows(flowsIn(rows, financeMonthRange(y, m - 1)), dueLinks);
      const soFar = financeMonthKey(at) === financeMonthKey(now) ? " (so far)" : "";
      return `${financeMonthLabel(at)}${soFar} | ${whole(sum.income)} | ${whole(sum.expense)} | ${whole(sum.net)}`;
    }),
    "month | income | spent | kept",
  );
  const [year, monthNumber] = financeMonthKey(now).split("-").map(Number);
  for (const [title, range] of [
    ["Spending by category this month so far", month],
    ["Spending by category last month", financeMonthRange(year, monthNumber - 2)],
  ] as const) {
    section(title, categoryShares(flowsIn(rows, range), dueLinks).map((c) => `${c.name}: ${whole(c.amount)}`));
  }

  section(
    "Budgets in their current period",
    budgets.map(
      (b) =>
        `${b.budget.name === b.budget.category.name ? b.budget.name : `${b.budget.name} (${b.budget.category.name})`}, ${b.budget.period.toLowerCase()} | ${whole(b.allocated)} | ${whole(b.spent)} | ${
          b.remaining.isNegative() ? `over by ${whole(b.remaining.abs())}` : `${whole(b.remaining)} left`
        } | ${percent(b.usage)}`,
    ),
    "budget | limit | spent | left | used",
  );
  section(
    "Scheduled in the next 30 days",
    upcoming.map(({ rule, date }) => `${financeDayKey(date)} | ${rule.name} | ${rule.type.toLowerCase().replace("_", " ")} | ${whole(rule.amount)}`),
  );
  section("Cash ahead", [
    `Cash at hand: ${money(runway.liquidBalance)} in ${runway.liquidAccountCount} accounts`,
    `Next 30 days: in ${money(runway.next30Days.inflow)}, out ${money(runway.next30Days.outflow)} with usual spending, leaving about ${money(runway.next30Days.projectedBalance)}`,
    ...(runway.runwayMonths === null ? [] : [`With no income the cash lasts about ${runway.runwayMonths} months`]),
  ]);

  const left = (d: (typeof dues)[number]) => Number(d.amount) - Number(d.amountSettled);
  const owed = (type: "RECEIVABLE" | "PAYABLE") => dues.filter((d) => d.type === type);
  section(
    "Lent and borrowed between people",
    (["RECEIVABLE", "PAYABLE"] as const).flatMap((type) => {
      const list = owed(type);
      if (list.length === 0) return [];
      const title = type === "RECEIVABLE" ? "Others owe the user" : "The user owes others";
      const total = `${title}: ${money(list.reduce((sum, d) => sum + left(d), 0))} across ${list.length}`;
      // Who it is counts as detail.
      if (!shareDetails) return [total];
      return [total, ...list.map((d) => `- ${d.personName}: ${money(left(d))}${d.dueDate ? `, due ${financeDayKey(d.dueDate)}` : ""}`)];
    }),
  );

  return out.join("\n").trim();
}

/* ── Lookups ──────────────────────────────────────────────────────────── */

const DAY = { type: "string", description: "Day as YYYY-MM-DD" };
const text = (args: Record<string, unknown>, key: string) => {
  const value = args[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

function readRange(args: Record<string, unknown>): DateRange {
  const day = (key: string) => {
    const value = text(args, key);
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`"${key}" must be a day like 2026-04-01`);
    const date = new Date(`${value}T12:00:00+05:30`);
    if (Number.isNaN(date.getTime())) throw new Error(`"${key}" isn't a real day`);
    return date;
  };
  return rangeForKind("CUSTOM", { from: day("from"), to: day("to") });
}

/** The entries a name means: an exact match, or everything containing it. */
function named<T extends { name: string }>(what: string, entries: Iterable<T>, asked: string): T[] {
  const all = [...entries];
  const wanted = asked.toLowerCase();
  const exact = all.filter((e) => e.name.toLowerCase() === wanted);
  const close = exact.length > 0 ? exact : all.filter((e) => e.name.toLowerCase().includes(wanted));
  if (close.length === 0) throw new Error(`No ${what} called "${asked}". There are: ${all.map((e) => e.name).join(", ")}`);
  return close;
}

export function buildTools(shareDetails: boolean, currency: string, now = new Date()): Tool[] {
  const money = moneyIn(currency);
  const tools: Tool[] = [
    {
      name: "money_flow",
      description:
        "Income, spending and what was kept between two days, in total and broken down. Use it for any period, category or account the summary doesn't already answer, and to compare periods.",
      parameters: {
        type: "object",
        properties: {
          from: DAY,
          to: DAY,
          group_by: { type: "string", enum: ["category", "month", "account"], description: "How to break it down" },
          category: { type: "string", description: "Only this category" },
          account: { type: "string", description: "Only this account" },
        },
        required: ["from", "to"],
      },
      run: (args) => moneyFlow(args, money),
    },
    {
      name: "investment_activity",
      description:
        "Money put into and taken out of investments between two days: bought, sold, and interest or dividends received. Use it for questions like how much was invested this year. For what is held now, the summary already has invested, current value and returns.",
      parameters: {
        type: "object",
        properties: {
          from: DAY,
          to: DAY,
          group_by: { type: "string", enum: ["class", "holding", "month"] },
          asset_class: { type: "string", enum: Object.values(ASSET_CLASSES).map((c) => c.label), description: "Only this class" },
        },
        required: ["from", "to"],
      },
      run: (args) => investmentActivity(args, money),
    },
    {
      name: "wealth_history",
      description: "Net worth, bank money, investments at market value and debts over time between two days.",
      parameters: { type: "object", properties: { from: DAY, to: DAY }, required: ["from", "to"] },
      run: async (args) => {
        const range = readRange(args);
        const points = await buildNetWorthHistory("CUSTOM", "ALL", now, range);
        // Enough to see the shape; the first and last always stay.
        const step = Math.max(1, Math.ceil(points.length / 30));
        return {
          points: points
            .filter((_, i) => i % step === 0 || i === points.length - 1)
            .map((p) => ({
              at: p.date,
              net_worth: money(p.netWorth),
              bank_and_cash: money(p.assets),
              investments: money(p.investments),
              debts: money(p.liabilities),
              ...(p.investmentsSource === "estimate" ? { note: "investments estimated at today's prices" } : {}),
            })),
        };
      },
    },
    {
      name: "account_balance_on",
      description: "An account's balance at the end of a past day.",
      parameters: {
        type: "object",
        properties: { account: { type: "string" }, day: DAY },
        required: ["account", "day"],
      },
      run: async (args) => {
        const { accounts } = await loadRefs();
        const range = readRange({ from: args.day, to: args.day });
        const matches = named("account", accounts.values(), text(args, "account") ?? "");
        return Promise.all(
          matches.slice(0, 6).map(async (a) => ({
            account: a.name,
            day: financeDayKey(range.to),
            [a.type === "CREDIT" || a.type === "LOAN" ? "owed" : "balance"]: money(await computeAccountBalance(a.id, range.to)),
          })),
        );
      },
    },
    {
      name: "calculate",
      description: "Exact arithmetic with + - * / and brackets, e.g. (1200.50 + 300) * 12. Use it for every sum the data doesn't already give. Plain numbers only, no commas or symbols.",
      parameters: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] },
      run: async (args) => {
        const expression = (text(args, "expression") ?? "").replace(/,/g, "");
        const result = evaluateAmountExpression(expression);
        if (result === null) throw new Error("Only numbers with + - * / and brackets");
        return { result, as_money: money(result) };
      },
    },
  ];
  if (shareDetails) {
    tools.push({
      name: "find_transactions",
      description:
        "Individual transactions by words, category, account, type, amount or date, with the total of all that match. Use it for a shop, a person, the biggest or latest ones, or a specific payment. Leave out from and to to search all time, as for \"ever\" or \"in total\".",
      parameters: {
        type: "object",
        properties: {
          words: { type: "string", description: "In the description, e.g. Swiggy" },
          category: { type: "string" },
          account: { type: "string" },
          type: {
            type: "string",
            enum: ["SPENDING", "INCOME", "INVESTMENT", "TRANSFER", "CREDIT_PAYMENT", "LOAN_PAYMENT"],
            description: "SPENDING and INCOME leave out investments and money lent or borrowed",
          },
          from: DAY,
          to: DAY,
          min_amount: { type: "number" },
          max_amount: { type: "number" },
          sort: { type: "string", enum: ["newest", "oldest", "largest"] },
          limit: { type: "integer", description: "How many to list, up to 50" },
        },
      },
      run: (args) => findTransactions(args, money),
    });
  }
  return tools;
}

async function moneyFlow(args: Record<string, unknown>, money: Money) {
  const range = readRange(args);
  const refs = await loadRefs();
  const { rows: all, dueLinks } = await loadFlows(range, { refs: Promise.resolve(refs) });
  const category = text(args, "category");
  const account = text(args, "account");
  const inCategory = category ? new Set(named("category", refs.categories.values(), category).map((c) => c.id)) : null;
  const inAccount = account ? new Set(named("account", refs.accounts.values(), account).map((a) => a.id)) : null;
  const rows = all.filter(
    (t) => (!inCategory || (t.categoryId && inCategory.has(t.categoryId))) && (!inAccount || (t.accountId && inAccount.has(t.accountId))),
  );
  const sum = summariseFlows(rows, dueLinks);
  return {
    period: range.label,
    ...(inCategory ? { categories: [...inCategory].map((id) => refs.categories.get(id)?.name) } : {}),
    ...(inAccount ? { accounts: [...inAccount].map((id) => refs.accounts.get(id)?.name) } : {}),
    income: money(sum.income),
    spent: money(sum.expense),
    kept: money(sum.net),
    breakdown: breakDown(rows, dueLinks, refs, text(args, "group_by") ?? "category", money),
    note: "Spending leaves out investments, transfers, card and loan payments, and money lent.",
  };
}

function breakDown(rows: LoadedFlow[], dueLinks: DueLinks, refs: Refs, by: string, money: Money) {
  const groups = new Map<string, LoadedFlow[]>();
  for (const t of rows) {
    if (!flowOf(t, dueLinks)) continue;
    const key =
      by === "month"
        ? financeMonthKey(t.occurredAt)
        : by === "account"
          ? ((t.accountId && refs.accounts.get(t.accountId)?.name) ?? "No account")
          : (t.category?.name ?? "Uncategorized");
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const list = [...groups].map(([name, group]) => {
    const { income, expense } = summariseFlows(group, dueLinks);
    return { name, income, expense, count: group.length };
  });
  list.sort((a, b) => (by === "month" ? a.name.localeCompare(b.name) : b.expense.plus(b.income).minus(a.expense.plus(a.income)).toNumber()));
  return list.map((g) => ({
    name: g.name,
    ...(g.income.isZero() ? {} : { income: money(g.income) }),
    ...(g.expense.isZero() ? {} : { spent: money(g.expense) }),
    transactions: g.count,
  }));
}

async function investmentActivity(args: Record<string, unknown>, money: Money) {
  const range = readRange(args);
  const wanted = text(args, "asset_class")?.toLowerCase();
  const by = text(args, "group_by") ?? "class";
  const all = await prisma.trade.findMany({
    where: { occurredAt: { gte: range.from, lte: range.to } },
    include: { holding: { select: { name: true, assetClass: true } } },
    orderBy: { occurredAt: "asc" },
  });
  const trades = all.filter((t) => !wanted || getAssetClassLabel(t.holding.assetClass).toLowerCase() === wanted);
  const blank = () => ({ bought: 0, sold: 0, income: 0 });
  const total = blank();
  const groups = new Map<string, ReturnType<typeof blank>>();
  for (const t of trades) {
    const key =
      by === "month" ? financeMonthKey(t.occurredAt) : by === "holding" ? t.holding.name : getAssetClassLabel(t.holding.assetClass);
    const sum = groups.get(key) ?? blank();
    const kind = t.action === "BUY" || t.action === "SIP_BUY" ? "bought" : t.action === "SELL" || t.action === "MATURITY" ? "sold" : "income";
    sum[kind] += Number(t.netAmount);
    total[kind] += Number(t.netAmount);
    groups.set(key, sum);
  }
  const show = (s: ReturnType<typeof blank>) => ({
    put_in: money(s.bought),
    taken_out: money(s.sold),
    interest_and_dividends: money(s.income),
  });
  return { period: range.label, total: show(total), breakdown: [...groups].map(([name, s]) => ({ name, ...show(s) })) };
}

async function findTransactions(args: Record<string, unknown>, money: Money) {
  const refs = await loadRefs();
  const and: Prisma.TransactionWhereInput[] = [];
  const words = text(args, "words");
  const category = text(args, "category");
  const account = text(args, "account");
  if (words)
    and.push({
      OR: [
        { description: { contains: words, mode: "insensitive" } },
        { category: { name: { contains: words, mode: "insensitive" } } },
        { trade: { holding: { name: { contains: words, mode: "insensitive" } } } },
      ],
    });
  if (category) and.push({ categoryId: { in: named("category", refs.categories.values(), category).map((c) => c.id) } });
  if (account) and.push({ OR: named("account", refs.accounts.values(), account).map((a) => touching(a.id)) });
  const type = text(args, "type");
  const dueLinks = await readDueLinks();
  if (type === "INVESTMENT") and.push({ trade: { isNot: null } });
  else if (type === "SPENDING" || type === "INCOME")
    // The same rule as every total in the app.
    and.push({ type: type === "INCOME" ? "INCOME" : "EXPENSE", trade: null, id: { notIn: [...dueLinks.keys()] } });
  else if (type) and.push({ type: type as Prisma.TransactionWhereInput["type"] });
  if (text(args, "from") || text(args, "to")) {
    const range = readRange({ from: text(args, "from") ?? "1970-01-01", to: text(args, "to") ?? financeDayKey(new Date()) });
    and.push({ occurredAt: { gte: range.from, lte: range.to } });
  }
  if (typeof args.min_amount === "number") and.push({ amount: { gte: args.min_amount } });
  if (typeof args.max_amount === "number") and.push({ amount: { lte: args.max_amount } });
  const where = { AND: and };
  const sort = text(args, "sort");
  const take = Math.min(50, Math.max(1, Number(args.limit) || 20));

  const [rows, totals] = await Promise.all([
    prisma.transaction.findMany({
      where,
      orderBy: sort === "largest" ? { amount: "desc" } : { occurredAt: sort === "oldest" ? "asc" : "desc" },
      take,
      include: { trade: { select: { action: true, holding: { select: { name: true } } } } },
    }),
    prisma.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: true }),
  ]);
  return {
    matches: totals.reduce((n, t) => n + t._count, 0),
    totals: Object.fromEntries(totals.map((t) => [t.type.toLowerCase(), money(t._sum.amount)])),
    listed: rows.map((t) => {
      const r = withRefs(t, refs);
      return {
        day: financeDayKey(t.occurredAt),
        type: t.trade ? `investment ${t.trade.action.toLowerCase().replace("_", " ")}` : dueLinks.has(t.id) ? "lent or borrowed" : t.type.toLowerCase(),
        amount: money(t.amount),
        description: t.description ?? "",
        category: r.category?.name ?? t.trade?.holding.name ?? "",
        account: r.account?.name ?? [r.fromAccount?.name, r.toAccount?.name].filter(Boolean).join(" to "),
      };
    }),
  };
}

/* ── What was looked up, for the line under an answer ─────────────────── */

/** "Spending, Apr – Jun 2026". Null for plain sums and for lookups that failed. */
export function describeLookup(name: string, args: Record<string, unknown>): string | null {
  const period = () => {
    try {
      return readRange({ from: args.from, to: args.to }).label;
    } catch {
      return null;
    }
  };
  const about = (what: string, when: string | null) => (when ? `${what}, ${when}` : what);
  if (name === "money_flow") return about(text(args, "category") ?? text(args, "account") ?? "Income and spending", period());
  if (name === "investment_activity") return about(text(args, "asset_class") ?? "Investments", period());
  if (name === "wealth_history") return about("Net worth", period());
  if (name === "account_balance_on") return about(text(args, "account") ?? "Balance", text(args, "day"));
  if (name === "find_transactions")
    return about(`Transactions${text(args, "words") ? ` with “${text(args, "words")}”` : ""}`, period());
  return null;
}
