"use client";

import * as React from "react";
import useSWR from "swr";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeftRight, LayoutGrid, ListOrdered, Target, TrendingUpDown } from "lucide-react";
import { Masked, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Treemap, type TreemapItem } from "@/components/charts/treemap";
import { Dumbbell, type DumbbellRow } from "@/components/charts/dumbbell";
import { FillColumns } from "@/components/charts/fill-columns";
import { vizColor } from "@/components/charts/palette";
import { EmptyState } from "@/components/ui/empty-state";
import { ACCOUNT_META, type AccountType } from "@/components/accounts/account-meta";
import { BUDGET_STATUS, periodClock } from "@/components/budgets/budgets-overview";
import { cn } from "@/lib/utils";
import { num, percent, type BudgetStatus, type ComparisonData, type ReportData } from "./report-data";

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
  const compact = useMaskedCompact();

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
        const text = compact(Math.abs(delta));
        return {
          key: name,
          label: name,
          sublabel: prev === 0 ? "new this period" : cur === 0 ? "nothing this period" : `was ${compact(prev)}`,
          previous: prev,
          current: cur,
          display: compact(cur),
          change: delta === 0 ? "no change" : `${delta > 0 ? "+" : "−"}${text}`,
          better: delta === 0 ? null : delta < 0,
          weight: Math.max(cur, prev),
        };
      })
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 8)
      .map(({ weight: _weight, ...row }) => row);
  }, [comparison, compact]);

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

const PERIOD_WORD: Record<string, string> = { WEEKLY: "week", MONTHLY: "month", YEARLY: "year" };

/** One plain sentence on whether the spending is ahead of the calendar. */
function paceLine(usage: number, gone: number | undefined, period: string) {
  const word = PERIOD_WORD[period] ?? "period";
  if (gone === undefined) return `${percent(usage)} of this ${word}'s budget used.`;
  if (usage >= 1) return `Used up with ${percent(Math.max(0, 1 - gone))} of the ${word} still to go.`;
  if (usage > gone + 0.05) return `Going faster than the ${word}, which is ${percent(gone)} over.`;
  return `On pace: the ${word} is ${percent(gone)} over.`;
}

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
  const [picked, setPicked] = React.useState<string | null>(null);
  // Only for the sentence on pace; the card reads fine without it.
  const { data: periods } = useSWR<Array<{ id: string; periodStart: string; periodEnd: string }>>("/api/budgets");
  const timeGone = React.useMemo(
    () => new Map((periods ?? []).map((p) => [p.id, periodClock(p.periodStart, p.periodEnd).fraction])),
    [periods],
  );
  const sorted = React.useMemo(
    () => [...data.budgets].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.usage - a.usage),
    [data.budgets],
  );
  const onTrack = data.budgets.filter((b) => b.status === "HEALTHY").length;
  // Opens on the one that needs a look first.
  const focus = sorted.find((b) => b.id === picked) ?? sorted[0];

  return (
    <WidgetCard index={index} label="Budget scorecard" className={className}>
      <WidgetHeader
        icon={<Target />}
        tint="lime"
        title="Budget scorecard"
        subtitle="Budgets running now. Full means used up"
        action={
          focus ? (
            <p className="text-right">
              <span className="block text-[22px] font-semibold leading-6 tracking-[-0.03em] @xl:text-[26px] @xl:leading-7">
                {onTrack}
                <span className="text-muted-foreground"> of {data.budgets.length}</span>
              </span>
              <span className="block text-xs text-muted-foreground">on track</span>
            </p>
          ) : undefined
        }
      />
      {!focus ? (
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
        <div className="mt-5 grid gap-6 @3xl:grid-cols-[230px_minmax(0,1fr)] @3xl:items-end @3xl:gap-10">
          <div className="min-w-0 @3xl:pb-6" aria-live="polite">
            <p className="flex items-center gap-2 text-[13px] font-medium">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: BUDGET_STATUS[focus.status].color }}
                aria-hidden
              />
              <span className="truncate">{focus.category}</span>
            </p>
            <p
              className={cn(
                "mt-1.5 text-[34px] font-semibold leading-none tracking-[-0.03em]",
                focus.status === "OVER_BUDGET" && "text-negative",
              )}
            >
              <Masked className="tabular">{money.compact(Math.abs(num(focus.remaining)))}</Masked>
              <span className="ml-1.5 text-[15px] font-medium tracking-normal text-muted-foreground">
                {num(focus.remaining) >= 0 ? "left" : "over"}
              </span>
            </p>
            <p className="mt-2.5 text-xs text-muted-foreground">
              <Masked className="tabular">{money.compact(num(focus.spent))}</Masked> spent of{" "}
              <Masked className="tabular">{money.compact(num(focus.allocated))}</Masked> ({percent(focus.usage)})
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground @3xl:min-h-[40px]">
              {paceLine(focus.usage, timeGone.get(focus.id), focus.period)}
            </p>
          </div>
          <FillColumns
            label="Budgets by how much is used"
            delay={0.25}
            selected={focus.id}
            onSelect={setPicked}
            items={sorted.map((b) => ({
              key: b.id,
              label: b.category,
              value: b.usage,
              color: BUDGET_STATUS[b.status].color,
              strong: b.status !== "HEALTHY",
              description: `${b.category}: ${percent(b.usage)} used, ${BUDGET_STATUS[b.status].label.toLowerCase()}`,
            }))}
          />
        </div>
      )}
    </WidgetCard>
  );
}
