"use client";

import * as React from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CreditCard,
  Landmark,
  Pencil,
  PieChart,
  Trash2,
  TrendingUp,
} from "lucide-react";
import type { TransactionRow as TxRow } from "@/hooks/use-data";
import { TransactionActions } from "@/components/transactions/transaction-actions";
import { labelFor } from "@/components/transactions/transaction-row";
import { Amount, Masked, PrivacyToggle, useMaskedCompact, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { Hint } from "@/components/kit/hint";
import { Segmented } from "@/components/kit/segmented";
import { RaceLines } from "@/components/charts/race-lines";
import { ColumnBars } from "@/components/charts/column-bars";
import { Meter } from "@/components/charts/meter";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import {
  eachFinanceDay,
  eachFinanceMonth,
  financeDayKey,
  financeDayLabel,
  financeMonthKey,
  financeMonthLabel,
  rangeForKind,
  type DateRange,
} from "@/lib/finance/dates";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isFresh } from "@/lib/fresh-items";

/* ── Same rules as the dashboard totals ────────────────────────────────── */

/** Income that counts as money in: not an investment flow, not a card refund, not money borrowed. */
export function isMoneyIn(tx: TxRow) {
  return tx.type === "INCOME" && !tx.trade && !tx.dueId && tx.account?.type !== "CREDIT";
}
/** Spending that counts as money out: expenses that are not investment buys or money lent. */
export function isMoneyOut(tx: TxRow) {
  return tx.type === "EXPENSE" && !tx.trade && !tx.dueId;
}
function isInvested(tx: TxRow) {
  return tx.type === "EXPENSE" && !!tx.trade;
}
/** Money moved between your own accounts, or lent/borrowed and repaid. */
function isMoved(tx: TxRow) {
  return tx.type === "TRANSFER" || tx.type === "CREDIT_PAYMENT" || tx.type === "LOAN_PAYMENT" || !!tx.dueId;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];

/** Monday-first weekday of a finance day key ("YYYY-MM-DD"). */
function weekdayOf(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export interface TransactionSummary {
  isLoading: boolean;
  complete: boolean;
  periodLabel: string;
  count: number;
  moneyIn: number;
  moneyOut: number;
  invested: number;
  moved: number;
  points: Array<{ key: string; label: string; a: number; b: number; dayIn: number; dayOut: number }>;
  categories: Array<{ id: string; name: string; color: string | null; amount: number }>;
  weekdays: Array<{ total: number; count: number }>;
  expenseCount: number;
}

/**
 * Totals for the list's filters over the chosen dates (this month when none
 * are set), from the same endpoint the list uses. Read-only.
 */
export function useTransactionSummary(
  filters: { type: string; accountId: string; search: string },
  period: DateRange | null,
): TransactionSummary {
  const month = React.useMemo(() => rangeForKind("MONTH"), []);
  const { from, to, label: periodLabel } = period ?? month;

  const params = new URLSearchParams();
  if (filters.type) params.set("type", filters.type);
  if (filters.accountId) params.set("accountId", filters.accountId);
  if (filters.search) params.set("search", filters.search);
  params.set("from", from.toISOString());
  params.set("to", to.toISOString());
  params.set("view", "summary");
  const { data, isLoading } = useSWR<{ items: TxRow[]; total: number }>(`/api/transactions?${params.toString()}`, {
    keepPreviousData: true,
  });

  return React.useMemo<TransactionSummary>(() => {
    const items = data?.items ?? [];
    let moneyIn = 0;
    let moneyOut = 0;
    let invested = 0;
    let moved = 0;
    let expenseCount = 0;
    const categories = new Map<string, { id: string; name: string; color: string | null; amount: number }>();
    const weekdays = WEEKDAYS.map(() => ({ total: 0, count: 0 }));
    const byDay = new Map<string, { in: number; out: number }>();

    for (const tx of items) {
      const amount = Number(tx.amount) || 0;
      const day = financeDayKey(new Date(tx.occurredAt));
      const entry = byDay.get(day) ?? { in: 0, out: 0 };
      if (isMoneyIn(tx)) {
        moneyIn += amount;
        entry.in += amount;
      } else if (isMoneyOut(tx)) {
        moneyOut += amount;
        entry.out += amount;
        expenseCount += 1;
        const id = tx.category?.id ?? "__uncategorized__";
        const cat = categories.get(id) ?? {
          id,
          name: tx.category?.name ?? "Uncategorized",
          color: tx.category?.color ?? null,
          amount: 0,
        };
        cat.amount += amount;
        categories.set(id, cat);
        const wd = weekdays[weekdayOf(day)];
        wd.total += amount;
        wd.count += 1;
      } else if (isInvested(tx)) {
        invested += amount;
      } else if (isMoved(tx)) {
        moved += amount;
      }
      byDay.set(day, entry);
    }

    // Running totals, by day for short periods and by month for long ones.
    const now = new Date();
    const end = to < now ? to : now;
    const points: TransactionSummary["points"] = [];
    if (from <= end) {
      const days = eachFinanceDay(from, end);
      let a = 0;
      let b = 0;
      if (days.length <= 62) {
        for (const d of days) {
          const e = byDay.get(financeDayKey(d));
          a += e?.in ?? 0;
          b += e?.out ?? 0;
          points.push({
            key: financeDayKey(d),
            label: financeDayLabel(d),
            a,
            b,
            dayIn: e?.in ?? 0,
            dayOut: e?.out ?? 0,
          });
        }
      } else {
        const byMonth = new Map<string, { in: number; out: number }>();
        for (const [day, e] of byDay) {
          const key = day.slice(0, 7);
          const m = byMonth.get(key) ?? { in: 0, out: 0 };
          m.in += e.in;
          m.out += e.out;
          byMonth.set(key, m);
        }
        for (const d of eachFinanceMonth(from, end)) {
          const key = financeMonthKey(d);
          const e = byMonth.get(key);
          a += e?.in ?? 0;
          b += e?.out ?? 0;
          points.push({ key, label: financeMonthLabel(d), a, b, dayIn: e?.in ?? 0, dayOut: e?.out ?? 0 });
        }
      }
    }

    return {
      isLoading: isLoading && !data,
      complete: !data || data.total <= items.length,
      periodLabel,
      count: data?.total ?? 0,
      moneyIn,
      moneyOut,
      invested,
      moved,
      points,
      categories: Array.from(categories.values()).sort((x, y) => y.amount - x.amount),
      weekdays,
      expenseCount,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, isLoading, from.getTime(), to.getTime(), periodLabel]);
}

/* ── Money in vs out: running totals race ──────────────────────────────── */

export function FlowRaceCard({ summary, className }: { summary: TransactionSummary; className?: string }) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const [active, setActive] = React.useState<number | null>(null);
  const kept = summary.moneyIn - summary.moneyOut;
  const point = active != null ? summary.points[active] : null;
  const hasFlow = summary.moneyIn > 0 || summary.moneyOut > 0;

  return (
    <WidgetCard index={0} label="Money in vs out" className={className}>
      <WidgetHeader
        icon={<TrendingUp />}
        tint="brand"
        title="Money in vs out"
        subtitle={`Running totals · ${summary.periodLabel}`}
        action={<PrivacyToggle />}
      />

      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 @[620px]:grid-cols-4">
        <Stat label="Money in" dot="bg-positive-fill" value={summary.moneyIn} delay={0.2} />
        <Stat label="Money out" dot="bg-negative-fill" value={summary.moneyOut} delay={0.25} />
        <Stat
          label={kept >= 0 ? "Kept" : "Overspent"}
          dot={kept >= 0 ? "bg-brand" : "bg-caution-fill"}
          value={Math.abs(kept)}
          delay={0.3}
          note={summary.moneyIn > 0 ? `${formatPercent(Math.max(0, kept) / summary.moneyIn, 0)} of income` : undefined}
        />
        <Stat
          label="Invested"
          dot="bg-[hsl(var(--viz-5))]"
          value={summary.invested}
          delay={0.35}
          note={summary.moved > 0 ? `${money.compact(summary.moved)} moved between accounts` : undefined}
          maskNote
        />
      </dl>

      {/* Two lines on phones, where the hint wraps, so the chart below stays put when it appears. */}
      <div className="mt-5 min-h-8 text-xs text-muted-foreground sm:min-h-[22px]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={point ? "scrub" : "hint"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            className="line-clamp-2 sm:truncate"
          >
            {point ? (
              <>
                <span className="font-medium text-foreground">By {point.label}</span> · in{" "}
                <Masked className="tabular font-semibold text-positive">{money.compact(point.a)}</Masked> · out{" "}
                <Masked className="tabular font-semibold text-negative">{money.compact(point.b)}</Masked>
                {point.dayIn || point.dayOut ? (
                  <>
                    {" "}
                    · that day <Masked className="tabular">+{money.compact(point.dayIn)}</Masked> /{" "}
                    <Masked className="tabular">−{money.compact(point.dayOut)}</Masked>
                  </>
                ) : null}
              </>
            ) : hasFlow ? (
              <Hint
                hover="The shaded gap is what you kept. Hover or use arrow keys to read a day."
                touch="The shaded gap is what you kept. Slide across to read a day."
              />
            ) : null}
          </motion.p>
        </AnimatePresence>
      </div>

      <div className="mt-2 flex-1">
        {summary.isLoading ? (
          <div className="shimmer h-[210px] rounded-2xl" />
        ) : !hasFlow ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<TrendingUp />}
            title={`No money in or out · ${summary.periodLabel === "This month" ? "this month" : summary.periodLabel}`}
            description="Income and spending that match your filters will race here."
            className="h-[210px] rounded-2xl border border-dashed border-border"
          />
        ) : (
          <RaceLines
            points={summary.points}
            height={210}
            activeIndex={active}
            onActiveChange={setActive}
            formatAxis={compact}
            describe={(p) => `By ${p.label}: in ${money.format(p.a)}, out ${money.format(p.b)}`}
            delay={0.25}
            label={`Running money in and out, ${summary.periodLabel}`}
          />
        )}
      </div>
      {!summary.complete ? (
        <p className="mt-3 text-[11px] text-muted-foreground">
          Based on the latest of {summary.count} transactions. Narrow the dates for exact totals.
        </p>
      ) : null}
    </WidgetCard>
  );
}

function Stat({
  label,
  dot,
  value,
  delay,
  note,
  maskNote,
}: {
  label: string;
  dot: string;
  value: number;
  delay: number;
  note?: string;
  maskNote?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className={cn("h-1.5 w-1.5 rounded-full", dot)} /> {label}
      </dt>
      <dd>
        <Amount value={value} delay={delay} className="mt-1 text-xl font-semibold tracking-[-0.025em]" />
        {note ? (
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {maskNote ? <Masked>{note}</Masked> : note}
          </p>
        ) : null}
      </dd>
    </div>
  );
}

/* ── Where it went: categories or weekdays ──────────────────────────────── */

const FALLBACK = [
  "hsl(var(--viz-1))",
  "hsl(var(--viz-3))",
  "hsl(var(--viz-5))",
  "hsl(var(--viz-4))",
  "hsl(var(--viz-2))",
  "hsl(var(--viz-6))",
];

export function WhereItWentCard({ summary, className }: { summary: TransactionSummary; className?: string }) {
  const money = useMoney();
  const [view, setView] = React.useState<"categories" | "weekdays">("categories");
  const [active, setActive] = React.useState<string | null>(null);
  const rows = summary.categories.map((c, i) => ({ ...c, fill: c.color ?? FALLBACK[i % FALLBACK.length] }));
  const top = rows.slice(0, 6);
  const rest = rows.slice(6).reduce((s, r) => s + r.amount, 0);
  const max = Math.max(1, ...top.map((r) => r.amount), rest);
  const total = summary.moneyOut;

  const peakIndex = summary.weekdays.reduce(
    (best, d, i, all) => (d.total > (best >= 0 ? all[best].total : 0) ? i : best),
    -1,
  );
  const activeDay = active ? WEEKDAYS.indexOf(active) : -1;
  const shownDay = activeDay >= 0 ? activeDay : peakIndex;

  const groupBy = (
    <Segmented
      size="sm"
      label="Group spending by"
      value={view}
      onChange={(v) => {
        setView(v);
        setActive(null);
      }}
      options={[
        { value: "categories", label: "Category" },
        { value: "weekdays", label: "Weekday" },
      ]}
    />
  );

  return (
    <WidgetCard index={1} label="Where it went" className={className}>
      <WidgetHeader
        icon={<PieChart />}
        tint="pink"
        title="Where it went"
        subtitle={`Spending · ${summary.periodLabel}`}
        action={<span className="hidden @[360px]:block">{groupBy}</span>}
      />
      <div className="mt-4 @[360px]:hidden">{groupBy}</div>

      {summary.isLoading ? (
        <div className="shimmer mt-5 h-[240px] rounded-2xl" />
      ) : total <= 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<PieChart />}
          title="No spending to break down"
          description="Expenses that match your filters will rank here."
          className="mt-2 flex-1"
        />
      ) : view === "categories" ? (
        <>
          <div className="mt-5">
            <p className="text-xs text-muted-foreground">Total spent</p>
            <Amount value={total} className="mt-0.5 text-2xl font-semibold tracking-[-0.025em]" delay={0.25} />
          </div>
          <ul className="mt-4 space-y-3">
            {top.map((row, i) => (
              <li key={row.id}>
                <div className="flex items-center gap-2 text-sm">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.fill }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                  <span className="tabular shrink-0 text-xs text-muted-foreground">
                    {formatPercent(row.amount / total, 0)}
                  </span>
                  <Masked className="tabular w-[4.5rem] shrink-0 text-right text-sm font-semibold">
                    {money.compact(row.amount)}
                  </Masked>
                </div>
                <Meter
                  className="mt-1.5"
                  value={row.amount / max}
                  color={row.fill}
                  delay={0.25 + i * 0.05}
                  label={`${row.name} share of spending`}
                />
              </li>
            ))}
            {rest > 0 ? (
              <li className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/45" />
                <span className="flex-1">Other ({rows.length - 6})</span>
                <Masked className="tabular">{money.compact(rest)}</Masked>
              </li>
            ) : null}
          </ul>
          <dl className="mt-auto grid grid-cols-3 gap-3 pt-5">
            <MiniFact label="Expenses" value={String(summary.expenseCount)} />
            <MiniFact
              label="Average"
              value={<Masked>{money.compact(summary.expenseCount ? total / summary.expenseCount : 0)}</Masked>}
            />
            <MiniFact label="Categories" value={String(rows.length)} />
          </dl>
        </>
      ) : (
        <>
          <div className="mt-5 min-h-[52px]" aria-live="polite">
            {shownDay >= 0 ? (
              <>
                <p className="text-xs text-muted-foreground">
                  {activeDay >= 0
                    ? WEEKDAY_NAMES[shownDay]
                    : `You spend most on ${WEEKDAY_NAMES[shownDay].toLowerCase()}`}
                </p>
                <Masked className="tabular mt-0.5 block text-2xl font-semibold tracking-[-0.025em]">
                  {money.format(summary.weekdays[shownDay].total)}
                </Masked>
                <p className="text-[11px] text-muted-foreground">
                  {summary.weekdays[shownDay].count} expense{summary.weekdays[shownDay].count === 1 ? "" : "s"} ·{" "}
                  {formatPercent(summary.weekdays[shownDay].total / total, 0)} of spending
                </p>
              </>
            ) : null}
          </div>
          <div className="mt-auto pt-5">
            <ColumnBars
              items={summary.weekdays.map((d, i) => ({
                key: WEEKDAYS[i],
                label: WEEKDAYS[i],
                value: d.total,
                description: `${WEEKDAY_NAMES[i]}: ${money.format(d.total)} across ${d.count} expense${d.count === 1 ? "" : "s"}`,
              }))}
              height={150}
              color="hsl(var(--viz-3))"
              activeKey={active}
              onActiveChange={setActive}
              delay={0.1}
              label="Spending by weekday"
            />
          </div>
        </>
      )}
    </WidgetCard>
  );
}

function MiniFact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border p-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 truncate text-sm font-semibold">{value}</dd>
    </div>
  );
}

/* ── Day-grouped transaction list ───────────────────────────────────────── */

const TYPE_TINT: Record<TxRow["type"], Tint> = {
  INCOME: "positive",
  EXPENSE: "negative",
  TRANSFER: "sky",
  CREDIT_PAYMENT: "violet",
  LOAN_PAYMENT: "amber",
};
const TYPE_ICON = {
  INCOME: ArrowDownLeft,
  EXPENSE: ArrowUpRight,
  TRANSFER: ArrowLeftRight,
  CREDIT_PAYMENT: CreditCard,
  LOAN_PAYMENT: Landmark,
} as const;

function dayHeading(key: string, sample: Date) {
  const today = financeDayKey(new Date());
  const yesterday = financeDayKey(new Date(Date.now() - 86_400_000));
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  return format(sample, "EEE, MMM d, yyyy");
}

export function TransactionList({
  items,
  runningBalances,
  onEdit,
  onDelete,
}: {
  items: TxRow[];
  runningBalances: Record<string, string> | null;
  onEdit: (tx: TxRow) => void;
  onDelete: (tx: TxRow) => void;
}) {
  const money = useMoney();
  const [acting, setActing] = React.useState<TxRow | null>(null);
  // The same functions for good, so adding rows below doesn't draw the ones above again.
  const latest = React.useRef({ onEdit, onDelete });
  latest.current = { onEdit, onDelete };
  const edit = React.useCallback((tx: TxRow) => latest.current.onEdit(tx), []);
  const remove = React.useCallback((tx: TxRow) => latest.current.onDelete(tx), []);
  const groups = React.useMemo(() => {
    const out: Array<{ key: string; date: Date; items: TxRow[]; net: number }> = [];
    for (const tx of items) {
      const date = new Date(tx.occurredAt);
      const key = financeDayKey(date);
      let group = out[out.length - 1];
      if (!group || group.key !== key) {
        group = { key, date, items: [], net: 0 };
        out.push(group);
      }
      group.items.push(tx);
      const amount = Number(tx.amount) || 0;
      if (isMoneyIn(tx)) group.net += amount;
      else if (isMoneyOut(tx)) group.net -= amount;
    }
    return out;
  }, [items]);

  return (
    <div>
      {/* Column labels (desktop) */}
      <div
        className="hidden grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_10rem_4.5rem] gap-3 px-3 pb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground lg:grid"
        aria-hidden
      >
        <span />
        <span>Description</span>
        <span>Account</span>
        <span>Category</span>
        <span className="text-right">Amount</span>
        <span />
      </div>
      <div className="space-y-4">
        {groups.map((group, gi) => (
          <section key={group.key} aria-label={dayHeading(group.key, group.date)}>
            {/* Solid on phones: a blur behind every heading is what makes a long list stutter. */}
            <div className="sticky top-[env(safe-area-inset-top)] z-[1] flex items-center gap-3 bg-card px-3 py-1.5 md:top-0 md:bg-card/95 md:backdrop-blur">
              <h4 className="text-xs font-semibold">{dayHeading(group.key, group.date)}</h4>
              <span className="h-px flex-1 bg-border" aria-hidden />
              {group.net !== 0 ? (
                <Masked
                  className={cn(
                    "tabular text-xs font-medium",
                    group.net > 0 ? "text-positive" : "text-muted-foreground",
                  )}
                >
                  {group.net > 0 ? "+" : "−"}
                  {money.format(Math.abs(group.net))}
                </Masked>
              ) : null}
            </div>
            <ul className="mt-1">
              {group.items.map((tx, i) => (
                <TxItem
                  key={tx.id}
                  tx={tx}
                  index={gi * 3 + i}
                  balance={runningBalances?.[tx.id] ?? null}
                  showBalance={!!runningBalances}
                  onEdit={edit}
                  onDelete={remove}
                  onAct={setActing}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <TransactionActions
        tx={acting}
        title={acting ? titleOf(acting) : ""}
        onClose={() => setActing(null)}
        onEdit={edit}
        onDelete={remove}
      />
    </div>
  );
}

const categoryOf = (tx: TxRow) => (tx.trade ? (tx.trade.holding?.name ?? "Investment") : (tx.category?.name ?? null));

function titleOf(tx: TxRow) {
  const category = categoryOf(tx);
  return tx.description || (category && !tx.trade ? category : labelFor(tx));
}

/** Rows that arrive one after the other when the page opens. Later ones are simply there. */
const ENTERING = 14;

const TxItem = React.memo(function TxItem({
  tx,
  index,
  balance,
  showBalance,
  onEdit,
  onDelete,
  onAct,
}: {
  tx: TxRow;
  index: number;
  balance: string | null;
  showBalance: boolean;
  onEdit: (tx: TxRow) => void;
  onDelete: (tx: TxRow) => void;
  /** Tapped, where there is no room for buttons. */
  onAct: (tx: TxRow) => void;
}) {
  const money = useMoney();
  // A row saved a moment ago glows once as it arrives.
  const [fresh] = React.useState(() => isFresh(tx.id));
  const invest = Boolean(tx.trade);
  const Icon = invest ? TrendingUp : TYPE_ICON[tx.type];
  const tint: Tint = invest ? "teal" : TYPE_TINT[tx.type];
  const sign = tx.type === "INCOME" ? "+" : tx.type === "EXPENSE" ? "-" : "";
  const tone = invest
    ? "text-foreground"
    : tx.type === "INCOME"
      ? "text-positive"
      : tx.type === "EXPENSE"
        ? "text-negative"
        : "text-foreground";
  const accountLabel =
    tx.type === "INCOME" || tx.type === "EXPENSE"
      ? (tx.account?.name ?? "—")
      : `${tx.fromAccount?.name ?? "?"} → ${tx.toAccount?.name ?? "?"}`;
  const categoryLabel = categoryOf(tx);
  const label = labelFor(tx);
  const title = titleOf(tx);

  return (
    <motion.li
      initial={index < ENTERING ? { opacity: 0, y: 6 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 320, damping: 30, delay: Math.min(index, ENTERING) * 0.02 }}
      className={cn(
        // Phones: icon, text and amount only; the whole row opens the actions.
        "group relative grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-muted max-lg:active:bg-muted sm:px-3 lg:grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_10rem_4.5rem]",
        fresh && "fresh-flash",
      )}
    >
      <IconChip icon={<Icon />} tint={tint} className="h-9 w-9" />

      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="flex min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground">
          {title !== label ? (
            // The icon already shows the type on phones; the line keeps its room for account and category.
            <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] font-medium group-hover:bg-card max-sm:hidden">
              {label}
            </span>
          ) : null}
          <span className="truncate lg:hidden">
            {accountLabel}
            {categoryLabel ? ` · ${categoryLabel}` : ""}
          </span>
        </p>
      </div>

      <p className="hidden truncate text-sm text-muted-foreground lg:block">{accountLabel}</p>
      <p className="hidden min-w-0 lg:block">
        {categoryLabel ? (
          <span className="inline-flex max-w-full items-center gap-1.5 truncate text-sm text-muted-foreground">
            {tx.category?.color && !invest ? (
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tx.category.color }} />
            ) : null}
            <span className="truncate">{categoryLabel}</span>
          </span>
        ) : (
          <span className="text-sm text-muted-foreground/60">—</span>
        )}
      </p>

      <div className="min-w-0 text-right">
        <Masked className={cn("tabular block whitespace-nowrap text-sm font-semibold", tone)}>
          {sign}
          {money.format(Number(tx.amount))}
        </Masked>
        {showBalance ? (
          <Masked className="tabular block whitespace-nowrap text-[11px] text-muted-foreground">
            {balance ? `Bal ${money.format(Number(balance))}` : "—"}
          </Masked>
        ) : null}
      </div>

      {/* Actions: inline on desktop (shown on hover or focus), a sheet on phones. */}
      <div className="flex justify-end max-lg:contents">
        <div className="hidden gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 lg:flex">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full"
            onClick={() => onEdit(tx)}
            aria-label="Edit"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-full hover:text-destructive"
            onClick={() => onDelete(tx)}
            aria-label="Delete"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        {/* A plain button, so a finger landing on it to scroll does nothing. */}
        <button
          type="button"
          onClick={() => onAct(tx)}
          aria-label={`Actions for ${title}`}
          aria-haspopup="dialog"
          className="absolute inset-0 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
        />
      </div>
    </motion.li>
  );
});
