"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeftRight, LayoutGrid, ListOrdered, Target, TrendingUpDown } from "lucide-react";
import { Masked, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Treemap, type TreemapItem } from "@/components/charts/treemap";
import { Dumbbell, type DumbbellRow } from "@/components/charts/dumbbell";
import { StackBar } from "@/components/charts/stack-bar";
import { BulletBar } from "@/components/charts/bullet-bar";
import { vizColor } from "@/components/charts/palette";
import { EmptyState } from "@/components/ui/empty-state";
import { ACCOUNT_META, type AccountType } from "@/components/accounts/account-meta";
import { BUDGET_STATUS } from "@/components/budgets/budgets-overview";
import { cn } from "@/lib/utils";
import { num, percent, type BudgetStatus, type ComparisonData, type ReportData } from "./report-data";
import { Fact } from "./overview-cards";

/* ── What the money went on ──────────────────────────────────────────────── */

export function CategoryMapCard({
  data,
  index = 0,
  className,
}: {
  data: ReportData;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  // Every expense carries a category (uncategorised ones default to the catch-all).
  const rows = React.useMemo(
    () =>
      data.categoryBreakdown
        .map((c, i) => ({ key: c.categoryId, label: c.name, value: c.amount, color: c.color ?? vizColor(i) }))
        .sort((a, b) => b.value - a.value),
    [data.categoryBreakdown],
  );

  const total = rows.reduce((s, r) => s + r.value, 0);
  const tiles: TreemapItem[] = rows.map((r) => ({
    key: r.key,
    label: r.label,
    value: r.value,
    color: r.color,
    caption: <Masked>{money.compact(r.value)}</Masked>,
  }));
  const top = rows[0];

  return (
    <WidgetCard index={index} label="Spending by category" className={className}>
      <WidgetHeader
        icon={<LayoutGrid />}
        tint="pink"
        title="Spending by category"
        subtitle={
          rows.length
            ? `${data.categoryBreakdown.length} categor${data.categoryBreakdown.length === 1 ? "y" : "ies"} · ${data.range.label}`
            : data.range.label
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<LayoutGrid />}
          title="No spending in this range"
          description="Expenses you record will be mapped here by category."
          className="mt-4"
        />
      ) : (
        <div className="mt-5 grid gap-5 @3xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <Treemap
              items={tiles}
              height={280}
              activeKey={active}
              onActiveChange={setActive}
              delay={0.25 + index * 0.06}
              label="Spending by category"
            />
            {top && total > 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{top.label}</span> took{" "}
                <span className="tabular font-medium text-foreground">{percent(top.value / total)}</span> of what you
                spent.
              </p>
            ) : null}
          </div>

          <ol
            className="min-w-0 space-y-0.5"
            onPointerLeave={() => setActive(null)}
            aria-label="Categories ranked by spend"
          >
            {rows.slice(0, 8).map((r, i) => {
              const share = total > 0 ? r.value / total : 0;
              return (
                <li
                  key={r.key}
                  onPointerEnter={() => setActive(r.key)}
                  className={cn(
                    "rounded-xl px-2 py-1.5 transition-colors",
                    active === r.key ? "bg-muted" : active ? "opacity-60" : "hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="tabular w-4 shrink-0 text-right text-[11px] text-muted-foreground">{i + 1}</span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ background: r.color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.label}</span>
                    <Masked className="tabular text-[13px] font-semibold">{money.compact(r.value)}</Masked>
                    <span className="tabular w-10 text-right text-[11px] text-muted-foreground">{percent(share)}</span>
                  </div>
                  <ShareBar share={share} color={r.color} delay={0.3 + i * 0.04} />
                </li>
              );
            })}
            {rows.length > 8 ? (
              <li className="px-2 pt-1 text-[11px] text-muted-foreground">
                and {rows.length - 8} more, {percent(rows.slice(8).reduce((s, r) => s + r.value, 0) / total)} together
              </li>
            ) : null}
          </ol>
        </div>
      )}
    </WidgetCard>
  );
}

function ShareBar({ share, color, delay }: { share: number; color: string; delay: number }) {
  const reduce = useReducedMotion();
  return (
    <div className="ml-[38px] mt-1.5 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${Math.max(2, share * 100)}%` }}
        transition={{ type: "spring", stiffness: 140, damping: 24, delay }}
      />
    </div>
  );
}

/* ── Which categories moved ──────────────────────────────────────────────── */

export function CategoryShiftCard({
  data,
  comparison,
  index = 0,
  className,
}: {
  data: ReportData;
  comparison?: ComparisonData;
  index?: number;
  className?: string;
}) {
  const money = useMoney();

  const rows: DumbbellRow[] = React.useMemo(() => {
    if (!comparison) return [];
    const now = new Map(comparison.current.categories.map((c) => [c.name, c.amount]));
    const before = new Map(comparison.previous.categories.map((c) => [c.name, c.amount]));
    const names = Array.from(new Set([...now.keys(), ...before.keys()]));
    return names
      .map((name) => {
        const cur = now.get(name) ?? 0;
        const prev = before.get(name) ?? 0;
        const delta = cur - prev;
        const text = money.compact(Math.abs(delta));
        return {
          key: name,
          label: name,
          sublabel: prev === 0 ? "new this period" : cur === 0 ? "nothing this period" : `was ${money.compact(prev)}`,
          previous: prev,
          current: cur,
          display: money.compact(cur),
          change: delta === 0 ? "no change" : `${delta > 0 ? "+" : "−"}${text}`,
          better: delta === 0 ? null : delta < 0,
          weight: Math.max(cur, prev),
        };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 8)
      .map(({ weight: _weight, ...row }) => row);
  }, [comparison, money]);

  const up = rows.filter((r) => r.better === false).length;
  const down = rows.filter((r) => r.better === true).length;

  return (
    <WidgetCard index={index} label="What changed" className={className}>
      <WidgetHeader
        icon={<TrendingUpDown />}
        tint="amber"
        title="What changed"
        subtitle={
          comparison ? `Top categories against ${comparison.previous.label.toLowerCase()}` : "Loading…"
        }
      />
      {!comparison ? (
        <div className="shimmer mt-5 h-[260px] rounded-2xl" />
      ) : rows.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<TrendingUpDown />}
          title="Nothing to compare"
          description="Categorised spending in either period will show here."
          className="mt-4"
        />
      ) : (
        <>
          <p className="mt-3 text-xs text-muted-foreground">
            <span className="font-medium text-negative">{up} up</span> ·{" "}
            <span className="font-medium text-positive">{down} down</span>
            {rows.length - up - down > 0 ? ` · ${rows.length - up - down} flat` : ""}
          </p>
          <Dumbbell
            rows={rows}
            delay={0.3 + index * 0.06}
            label="Category spend now against before"
            className="-mx-2 mt-2"
          />
        </>
      )}
    </WidgetCard>
  );
}

/* ── Money in and out by account ─────────────────────────────────────────── */

export function AccountActivityCard({
  data,
  index = 0,
  className,
}: {
  data: ReportData;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const reduce = useReducedMotion();
  const rows = React.useMemo(
    () =>
      data.accountPerformance
        .filter((a) => a.income > 0 || a.expense > 0)
        .sort((a, b) => b.income + b.expense - (a.income + a.expense)),
    [data.accountPerformance],
  );
  const max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expense]));

  return (
    <WidgetCard index={index} label="By account" className={className}>
      <WidgetHeader
        icon={<ArrowLeftRight />}
        tint="sky"
        title="By account"
        subtitle="Spent on the left, received on the right"
      />
      {rows.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<ArrowLeftRight />}
          title="No account activity"
          description="Income and expenses in this range will be split by account."
          className="mt-4"
        />
      ) : (
        <ul className="-mx-2 mt-4 space-y-1">
          {rows.map((r, i) => {
            const meta = ACCOUNT_META[r.type as AccountType] ?? ACCOUNT_META.SAVINGS;
            const Icon = meta.Icon;
            const spring = { type: "spring" as const, stiffness: 140, damping: 24, delay: 0.3 + i * 0.05 };
            return (
              <li key={r.id} className="rounded-xl px-2 py-2 transition-colors hover:bg-muted/60">
                <div className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{r.name}</span>
                  <Masked
                    className={cn("tabular text-[12px] font-semibold", r.net >= 0 ? "text-positive" : "text-negative")}
                  >
                    {`${r.net > 0 ? "+" : r.net < 0 ? "−" : ""}${money.compact(Math.abs(r.net))}`}
                  </Masked>
                </div>
                <div className="mt-1.5 grid grid-cols-2 items-center gap-px" aria-hidden>
                  <div className="flex h-2 justify-end overflow-hidden rounded-l-full bg-muted">
                    <motion.div
                      className="h-full rounded-l-full bg-negative-fill"
                      initial={reduce ? false : { width: 0 }}
                      animate={{ width: `${(r.expense / max) * 100}%` }}
                      transition={spring}
                    />
                  </div>
                  <div className="flex h-2 overflow-hidden rounded-r-full bg-muted">
                    <motion.div
                      className="h-full rounded-r-full bg-positive-fill"
                      initial={reduce ? false : { width: 0 }}
                      animate={{ width: `${(r.income / max) * 100}%` }}
                      transition={spring}
                    />
                  </div>
                </div>
                <div className="tabular mt-1 flex justify-between text-[11px] text-muted-foreground">
                  <Masked>{r.expense > 0 ? `−${money.compact(r.expense)}` : "—"}</Masked>
                  <Masked>{r.income > 0 ? `+${money.compact(r.income)}` : "—"}</Masked>
                </div>
                <span className="sr-only">
                  {`${r.name}: spent ${money.format(r.expense)}, received ${money.format(r.income)}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

/* ── Budget scorecard ────────────────────────────────────────────────────── */

const STATUS_ORDER: Record<BudgetStatus, number> = { OVER_BUDGET: 0, NEAR_LIMIT: 1, HEALTHY: 2 };

export function BudgetScoreCard({
  data,
  index = 0,
  className,
}: {
  data: ReportData;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const sorted = React.useMemo(
    () => [...data.budgets].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.usage - a.usage),
    [data.budgets],
  );
  const count = (s: BudgetStatus) => data.budgets.filter((b) => b.status === s).length;
  // Budgets run on different periods, so their amounts aren't summed; usage is comparable.
  const mostUsed = data.budgets.reduce<ReportData["budgets"][number] | null>(
    (m, b) => (b.usage > (m?.usage ?? 0) ? b : m),
    null,
  );
  const statuses: BudgetStatus[] = ["HEALTHY", "NEAR_LIMIT", "OVER_BUDGET"];

  return (
    <WidgetCard index={index} label="Budget scorecard" className={className}>
      <WidgetHeader
        icon={<Target />}
        tint="lime"
        title="Budget scorecard"
        subtitle="Over-limit budgets first, then those close to it"
      />
      {data.budgets.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<ListOrdered />}
          title="No budgets yet"
          description="Create budgets to see how each one is holding up."
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-5 grid gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] @3xl:items-end">
            <dl className="grid grid-cols-3 gap-3">
              <Fact label="Budgets" value={data.budgets.length} />
              <Fact label="Over the limit" value={count("OVER_BUDGET")} />
              <Fact label="Most used" value={mostUsed ? `${percent(mostUsed.usage)} · ${mostUsed.category}` : "—"} />
            </dl>
            <div>
              <StackBar
                items={statuses.map((s) => ({
                  key: s,
                  label: BUDGET_STATUS[s].label,
                  value: count(s),
                  color: BUDGET_STATUS[s].color,
                }))}
                activeKey={active}
                onActiveChange={setActive}
                height={10}
                delay={0.3 + index * 0.06}
                label="Budgets by status"
              />
              <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                {statuses.map((s) => (
                  <li key={s} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: BUDGET_STATUS[s].color }} aria-hidden />
                    {BUDGET_STATUS[s].label}
                    <span className="tabular font-semibold text-foreground">{count(s)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <ul className="-mx-2 mt-5 grid gap-x-4 gap-y-1 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {sorted.map((b, i) => {
              const remaining = num(b.remaining);
              const dim = active != null && active !== b.status;
              return (
                <li
                  key={b.id}
                  className={cn(
                    "rounded-xl px-2 py-2.5 transition-[background-color,opacity] hover:bg-muted/60",
                    dim && "opacity-40",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium leading-tight">{b.category}</p>
                      <p className="text-[11px] leading-tight text-muted-foreground">
                        {b.period.charAt(0) + b.period.slice(1).toLowerCase()} ·{" "}
                        <Masked className="tabular">
                          {money.compact(num(b.spent))} of {money.compact(num(b.allocated))}
                        </Masked>
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p
                        className={cn(
                          "tabular text-[13px] font-semibold leading-tight",
                          b.status === "OVER_BUDGET" && "text-negative",
                        )}
                      >
                        {percent(b.usage)}
                      </p>
                      <Masked
                        className={cn(
                          "tabular text-[11px] leading-tight",
                          remaining >= 0 ? "text-muted-foreground" : "text-negative",
                        )}
                      >
                        {remaining >= 0
                          ? `${money.compact(remaining)} left`
                          : `${money.compact(Math.abs(remaining))} over`}
                      </Masked>
                    </div>
                  </div>
                  <BulletBar
                    className="mt-2"
                    value={b.usage}
                    color={BUDGET_STATUS[b.status].color}
                    delay={0.3 + Math.min(i, 12) * 0.04}
                    label={`${b.category}: ${percent(b.usage)} of ${money.format(num(b.allocated))} used`}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </WidgetCard>
  );
}
