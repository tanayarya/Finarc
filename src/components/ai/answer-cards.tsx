"use client";

import * as React from "react";
import Link from "next/link";
import { addDays, differenceInCalendarDays, format } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { ACCOUNT_META, utilizationColor, type AccountType } from "@/components/accounts/account-meta";
import { Meter } from "@/components/charts/meter";
import { vizColor } from "@/components/charts/palette";
import { Amount, Masked, useMoney } from "@/components/kit/money";
import { DeltaPill, Dot } from "@/components/kit/widget";
import type { DashboardData } from "@/hooks/use-data";
import type { AICard } from "@/lib/ai-cards";
import { formatPercent } from "@/lib/format";

interface CardProps {
  data: DashboardData;
}

const CARDS: Record<
  AICard,
  {
    title: string;
    href: string;
    Body: React.ComponentType<CardProps>;
    has: (d: DashboardData) => boolean;
  }
> = {
  networth: {
    title: "Net worth",
    href: "/accounts",
    Body: NetWorth,
    has: (d) => Number(d.summary.totalAssets) !== 0 || Number(d.summary.totalLiabilities) !== 0,
  },
  cashflow: {
    title: "This month",
    href: "/reports",
    Body: CashFlow,
    has: (d) => Number(d.summary.income) > 0 || Number(d.summary.expense) > 0,
  },
  spending: {
    title: "Spending this month",
    href: "/reports",
    Body: Spending,
    has: (d) => d.categoryBreakdown.length > 0,
  },
  budgets: { title: "Budgets", href: "/budgets", Body: Budgets, has: (d) => d.budgets.length > 0 },
  upcoming: {
    title: "Coming up",
    href: "/recurring",
    Body: Upcoming,
    has: (d) => comingUp(d).length > 0,
  },
  cards: {
    title: "Credit cards",
    href: "/accounts",
    Body: CreditCards,
    has: (d) => creditCards(d).length > 0,
  },
  accounts: {
    title: "Your accounts",
    href: "/accounts",
    Body: Accounts,
    has: (d) => d.accountDistribution.some((a) => a.amount > 0),
  },
  investments: {
    title: "Investments",
    href: "/investments",
    Body: Investments,
    has: (d) => d.portfolio.holdingsCount > 0,
  },
  invested: {
    title: "Money invested",
    href: "/investments",
    Body: Invested,
    has: (d) => d.portfolio.totalInvested > 0,
  },
};

/** One picture in an answer, drawn from the same figures as the dashboard. */
export function AnswerCard({
  kind,
  data,
  delay = 0,
  onNavigate,
}: {
  kind: AICard;
  data: DashboardData;
  delay?: number;
  onNavigate: () => void;
}) {
  const reduce = useReducedMotion();
  const { title, href, Body, has } = CARDS[kind];
  if (!has(data)) return null;
  return (
    <motion.section
      aria-label={title}
      initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay }}
      className="rounded-[22px] bg-card p-4 md:bg-muted/60"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h4 className="text-[13px] font-medium text-muted-foreground">{title}</h4>
        <Link
          href={href}
          onClick={onNavigate}
          className="group -my-1 -mr-1.5 inline-flex h-7 items-center gap-0.5 rounded-full pl-2 pr-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          Open
          <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
      <Body data={data} />
    </motion.section>
  );
}

const BIG = "text-[30px] font-semibold leading-none tracking-[-0.035em]";

function Row({
  color,
  label,
  value,
  note,
}: {
  color?: string;
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      {color ? <Dot color={color} /> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {note ? <span className="tabular shrink-0 text-xs text-muted-foreground">{note}</span> : null}
      <span className="tabular shrink-0 font-semibold">{value}</span>
    </div>
  );
}

/** One bar split by share, with hairline gaps. */
function SplitBar({ parts }: { parts: Array<{ key: string; value: number; color: string }> }) {
  return (
    <div className="flex h-3 gap-[3px]" aria-hidden>
      {parts.map((p) => (
        <motion.span
          key={p.key}
          className="h-full min-w-[4px] rounded-[4px] first:rounded-l-full last:rounded-r-full"
          style={{ background: p.color, flexBasis: 0 }}
          initial={{ flexGrow: 0.2 }}
          animate={{ flexGrow: Math.max(p.value, 0.0001) }}
          transition={{ type: "spring", stiffness: 90, damping: 18, delay: 0.15 }}
        />
      ))}
    </div>
  );
}

function NetWorth({ data }: CardProps) {
  const money = useMoney();
  const assets = Number(data.summary.totalAssets);
  const debts = Number(data.summary.totalLiabilities);
  const both = assets + debts || 1;
  return (
    <div className="space-y-3.5">
      <Amount value={data.summary.netWorth} className={BIG} fractionDigits={0} />
      <SplitBar
        parts={[
          { key: "own", value: assets / both, color: "hsl(var(--positive-fill))" },
          ...(debts > 0 ? [{ key: "owe", value: debts / both, color: "hsl(var(--negative-fill))" }] : []),
        ]}
      />
      <div className="space-y-2">
        <Row color="hsl(var(--positive-fill))" label="You own" value={<Masked>{money.compact(assets)}</Masked>} />
        <Row color="hsl(var(--negative-fill))" label="You owe" value={<Masked>{money.compact(debts)}</Masked>} />
      </div>
    </div>
  );
}

function CashFlow({ data }: CardProps) {
  const money = useMoney();
  const income = Number(data.summary.income);
  const expense = Number(data.summary.expense);
  const net = Number(data.summary.net);
  const top = Math.max(income, expense, 1);
  return (
    <div>
      <Amount value={Math.abs(net)} className={BIG} fractionDigits={0} />
      <p className="mt-1.5 text-[13px] text-muted-foreground">{net >= 0 ? "kept so far" : "more out than in"}</p>
      <div className="mt-4 space-y-3">
        {[
          { label: "In", value: income, color: "hsl(var(--positive-fill))" },
          { label: "Out", value: expense, color: "hsl(var(--negative-fill))" },
        ].map((flow, i) => (
          <div key={flow.label} className="grid grid-cols-[2rem_1fr_auto] items-center gap-2.5 text-sm">
            <span className="text-muted-foreground">{flow.label}</span>
            <Meter
              value={flow.value / top}
              color={flow.color}
              height={12}
              delay={0.15 + i * 0.08}
              className="bg-transparent"
            />
            <span className="tabular font-semibold">
              <Masked>{money.compact(flow.value)}</Masked>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function bySpending(data: DashboardData) {
  return [...data.categoryBreakdown].sort((a, b) => b.amount - a.amount);
}

function Spending({ data }: CardProps) {
  const money = useMoney();
  const sorted = bySpending(data);
  const total = sorted.reduce((sum, c) => sum + c.amount, 0);
  const parts = sorted
    .slice(0, 4)
    .map((c, i) => ({ key: c.categoryId, label: c.name, value: c.amount, color: c.color ?? vizColor(i) }));
  const rest = sorted.slice(4);
  if (rest.length > 0)
    parts.push({
      key: "rest",
      label: `${rest.length} more`,
      value: rest.reduce((sum, c) => sum + c.amount, 0),
      color: "hsl(var(--muted-foreground) / 0.45)",
    });
  return (
    <div className="space-y-3.5">
      <Amount value={total} className={BIG} fractionDigits={0} />
      <SplitBar parts={parts} />
      <div className="space-y-2">
        {parts.map((p) => (
          <Row
            key={p.key}
            color={p.color}
            label={p.label}
            note={formatPercent(total > 0 ? p.value / total : 0, 0)}
            value={<Masked>{money.compact(p.value)}</Masked>}
          />
        ))}
      </div>
    </div>
  );
}

function topBudgets(data: DashboardData) {
  return [...data.budgets].sort((a, b) => b.usage - a.usage).slice(0, 4);
}

function Budgets({ data }: CardProps) {
  const money = useMoney();
  const sorted = topBudgets(data);
  return (
    <div className="space-y-3.5">
      {sorted.map((b, i) => {
        const left = Number(b.remaining);
        const color =
          b.status === "OVER_BUDGET"
            ? "hsl(var(--negative-fill))"
            : b.status === "NEAR_LIMIT"
              ? "hsl(var(--caution-fill))"
              : "hsl(var(--positive-fill))";
        return (
          <div key={b.id}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{b.name}</span>
              <span className="tabular shrink-0 text-[13px] text-muted-foreground">
                <span className={left < 0 ? "font-semibold text-negative" : "font-semibold text-foreground"}>
                  <Masked>{money.compact(Math.abs(left))}</Masked>
                </span>{" "}
                {left < 0 ? "over" : "left"}
              </span>
            </div>
            <Meter value={b.usage} color={color} height={8} delay={0.1 + i * 0.06} className="bg-foreground/[0.08]" />
          </div>
        );
      })}
    </div>
  );
}

function comingUp(data: DashboardData) {
  const today = new Date();
  return [
    ...data.upcomingRecurring
      .filter((r) => r.type !== "INCOME" && Number(r.amount) > 0)
      .map((r) => ({ key: `${r.ruleId}-${r.date}`, name: r.name, date: new Date(r.date), amount: Number(r.amount) })),
    ...data.creditObligations
      .filter((c) => c.daysUntilDue != null && Number(c.balance) > 0 && c.type === "CREDIT")
      .map((c) => ({
        key: c.id,
        name: c.name,
        date: addDays(today, c.daysUntilDue as number),
        amount: Number(c.balance),
      })),
  ]
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(0, 4);
}

function whenLabel(date: Date) {
  const days = differenceInCalendarDays(date, new Date());
  if (days < 0) return "Overdue";
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `In ${days} days`;
}

function Upcoming({ data }: CardProps) {
  const money = useMoney();
  return (
    <ul className="space-y-2.5">
      {comingUp(data).map((item) => (
        <li key={item.key} className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-content-center rounded-[14px] bg-background text-center md:bg-card md:shadow-card">
            <span className="tabular text-[15px] font-semibold leading-none">{format(item.date, "d")}</span>
            <span className="mt-0.5 text-[10px] leading-none text-muted-foreground">{format(item.date, "MMM")}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{item.name}</span>
            <span className="block text-xs text-muted-foreground">{whenLabel(item.date)}</span>
          </span>
          <span className="tabular shrink-0 text-sm font-semibold">
            <Masked>{money.compact(item.amount)}</Masked>
          </span>
        </li>
      ))}
    </ul>
  );
}

function creditCards(data: DashboardData) {
  return data.creditObligations
    .filter((c) => c.type === "CREDIT")
    .sort((a, b) => Number(b.balance) - Number(a.balance))
    .slice(0, 4);
}

function CreditCards({ data }: CardProps) {
  const money = useMoney();
  return (
    <div className="space-y-3.5">
      {creditCards(data).map((c, i) => {
        const owed = Math.max(0, Number(c.balance));
        const limit = Number(c.creditLimit ?? 0);
        return (
          <div key={c.id}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate font-medium">{c.name}</span>
              <span className="tabular shrink-0 font-semibold">
                <Masked>{money.compact(owed)}</Masked>
              </span>
            </div>
            {limit > 0 ? (
              <Meter
                value={owed / limit}
                color={utilizationColor(owed / limit)}
                height={8}
                delay={0.1 + i * 0.06}
                className="mt-1.5 bg-foreground/[0.08]"
              />
            ) : null}
            <p className="mt-1.5 flex justify-between gap-3 text-xs text-muted-foreground">
              <span>
                {owed === 0
                  ? "Nothing to pay"
                  : c.daysUntilDue == null
                    ? "No due date set"
                    : c.daysUntilDue <= 0
                      ? "Due today"
                      : `Due in ${c.daysUntilDue} day${c.daysUntilDue === 1 ? "" : "s"}`}
              </span>
              {limit > 0 ? <span>{formatPercent(owed / limit, 0)} of limit</span> : null}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function topAccounts(data: DashboardData) {
  return data.accountDistribution
    .filter((a) => a.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5);
}

function Accounts({ data }: CardProps) {
  const money = useMoney();
  const sorted = topAccounts(data);
  const top = sorted[0]?.amount || 1;
  return (
    <div className="space-y-3">
      {sorted.map((a, i) => (
        <div key={a.accountId}>
          <Row label={a.name} value={<Masked>{money.compact(a.amount)}</Masked>} />
          <Meter
            value={a.amount / top}
            color={ACCOUNT_META[a.type as AccountType]?.color ?? vizColor(i)}
            height={8}
            delay={0.1 + i * 0.05}
            className="mt-1.5 bg-transparent"
          />
        </div>
      ))}
    </div>
  );
}

const TYPE_LABELS: Record<string, string> = {
  STOCK: "Stocks",
  MUTUAL_FUND: "Mutual funds",
  BOND: "Bonds",
  FIXED_DEPOSIT: "Fixed deposits",
  PROVIDENT_FUND: "Provident fund",
  COMMODITY: "Commodities",
};

function Investments({ data }: CardProps) {
  const p = data.portfolio;
  return (
    <PortfolioSplit
      total={p.totalCurrentValue}
      byType={p.byType}
      badge={p.totalInvested > 0 ? <DeltaPill value={p.totalPnl / p.totalInvested} /> : null}
    />
  );
}

/** What was put in, and nothing about how it did. */
function Invested({ data }: CardProps) {
  return <PortfolioSplit total={data.portfolio.totalInvested} byType={data.portfolio.investedByType} />;
}

function PortfolioSplit({
  total,
  byType,
  badge,
}: {
  total: number;
  byType: Record<string, number>;
  badge?: React.ReactNode;
}) {
  const money = useMoney();
  const parts = Object.entries(byType)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([type, value], i) => ({
      key: type,
      label: TYPE_LABELS[type] ?? type.toLowerCase().replace(/_/g, " "),
      value,
      color: vizColor(i),
    }));
  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <Amount value={total} className={BIG} fractionDigits={0} />
        {badge}
      </div>
      <SplitBar parts={parts} />
      <div className="space-y-2">
        {parts.map((part) => (
          <Row
            key={part.key}
            color={part.color}
            label={part.label}
            value={<Masked>{money.compact(part.value)}</Masked>}
          />
        ))}
      </div>
    </div>
  );
}

/** The names a card lists, so the same list isn't also written out above it. */
export function namesOnCard(kind: AICard, data: DashboardData): string[] {
  if (kind === "cards") return creditCards(data).map((c) => c.name);
  if (kind === "upcoming") return comingUp(data).map((item) => item.name);
  if (kind === "budgets") return topBudgets(data).map((b) => b.name);
  if (kind === "accounts") return topAccounts(data).map((a) => a.name);
  if (kind === "spending")
    return bySpending(data)
      .slice(0, 4)
      .map((c) => c.name);
  return [];
}
