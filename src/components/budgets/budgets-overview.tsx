"use client";

import * as React from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import { Gauge, Pencil, Radar as RadarIcon, Tag, Trash2 } from "lucide-react";
import { Amount, Masked, PrivacyToggle, toNumber, useMaskedCompact, useMoney, usePrivacy } from "@/components/kit/money";
import { WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { Segmented } from "@/components/kit/segmented";
import { PaceChart } from "@/components/charts/pace-chart";
import { Radar } from "@/components/charts/radar";
import { BulletBar } from "@/components/charts/bullet-bar";
import { Meter } from "@/components/charts/meter";
import { clamp } from "@/components/charts/geometry";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { BudgetWithProgress, Category, TransactionRow } from "@/hooks/use-data";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ── Shared helpers ─────────────────────────────────────────────────────── */

type Budget = BudgetWithProgress;
type Status = Budget["status"];
type Period = Budget["period"];

export const BUDGET_STATUS: Record<Status, { label: string; tint: Tint; color: string; pill: string }> = {
  HEALTHY: {
    label: "Healthy",
    tint: "positive",
    color: "hsl(var(--positive-fill))",
    pill: "bg-positive-fill/15 text-positive",
  },
  NEAR_LIMIT: {
    label: "Near limit",
    tint: "caution",
    color: "hsl(var(--caution-fill))",
    pill: "bg-caution-fill/15 text-caution",
  },
  OVER_BUDGET: {
    label: "Over budget",
    tint: "negative",
    color: "hsl(var(--negative-fill))",
    pill: "bg-negative-fill/15 text-negative",
  },
};

const PERIODS: Period[] = ["MONTHLY", "WEEKLY", "YEARLY"];
const PERIOD_LABEL: Record<Period, string> = { WEEKLY: "Weekly", MONTHLY: "Monthly", YEARLY: "Yearly" };
const DAY_MS = 86_400_000;

/**
 * Where today sits in a budget period. Works in whole days from the period's
 * own start so it agrees with the server's window whatever the time zones.
 */
export function periodClock(startIso: string, endIso: string, now = Date.now()) {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  const totalDays = Math.max(1, Math.round((end - start) / DAY_MS));
  const todayIndex = clamp(Math.floor((now - start) / DAY_MS), 0, totalDays - 1);
  const elapsed = todayIndex + 1;
  /** Mid-day of day i, so labels land on the right date in any time zone. */
  const dayDate = (i: number) => new Date(start + i * DAY_MS + DAY_MS / 2);
  return {
    start,
    end,
    totalDays,
    todayIndex,
    elapsed,
    /** Days left including today. */
    daysLeft: totalDays - todayIndex,
    /** Share of the period over by the end of today. */
    fraction: elapsed / totalDays,
    dayDate,
    rangeLabel: `${format(dayDate(0), "MMM d")} – ${format(dayDate(totalDays - 1), "MMM d")}`,
  };
}

function plural(n: number, word: string, many = `${word}s`) {
  return `${n} ${n === 1 ? word : many}`;
}

function StatusPill({ status }: { status: Status }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", BUDGET_STATUS[status].pill)}>
      {BUDGET_STATUS[status].label}
    </span>
  );
}

function CategoryChip({ name, color, size = "md" }: { name: string; color: string | null; size?: "sm" | "md" }) {
  const tone = color ?? "hsl(var(--muted-foreground))";
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full font-semibold",
        size === "md" ? "h-9 w-9 text-sm" : "h-8 w-8 text-xs",
      )}
      style={{ color: tone }}
    >
      <span className="absolute inset-0 rounded-full opacity-[0.14]" style={{ background: tone }} />
      <span className="relative">{name.trim().charAt(0).toUpperCase() || "•"}</span>
    </span>
  );
}

function IconAction({
  label,
  onClick,
  icon,
  destructive,
}: {
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
  destructive?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-8 w-8 rounded-full [&_svg]:h-4 [&_svg]:w-4", destructive && "hover:text-destructive")}
          onClick={onClick}
          aria-label={label}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/* ── Spending pace: cumulative spend across the period vs an even pace ─── */

/**
 * Daily spend for one period's budgets, read from the same expenses the
 * server counts (expense type, a budgeted category, not an investment buy,
 * inside the period window).
 */
function useBudgetPace(budgets: Budget[], period: Period | null) {
  const group = React.useMemo(() => (period ? budgets.filter((b) => b.period === period) : []), [budgets, period]);
  const first = group[0];
  const key = first
    ? `/api/transactions?${new URLSearchParams({
        type: "EXPENSE",
        from: first.periodStart,
        to: first.periodEnd,
        view: "summary",
      }).toString()}`
    : null;
  const { data } = useSWR<{ items: TransactionRow[]; total: number }>(key);

  return React.useMemo(() => {
    if (!first) return null;
    const clock = periodClock(first.periodStart, first.periodEnd);
    const categories = new Set(group.map((b) => b.category.id));
    const limit = group.reduce((sum, b) => sum + toNumber(b.allocated), 0);
    const spent = group.reduce((sum, b) => sum + toNumber(b.spent), 0);

    const daily = new Array<number>(clock.elapsed).fill(0);
    for (const tx of data?.items ?? []) {
      if (tx.type !== "EXPENSE" || tx.trade || !tx.category || !categories.has(tx.category.id)) continue;
      const at = new Date(tx.occurredAt).getTime();
      if (at < clock.start || at > clock.end) continue;
      // Anything dated later this period counts toward today, as the total does.
      daily[clamp(Math.floor((at - clock.start) / DAY_MS), 0, clock.todayIndex)] += toNumber(tx.amount);
    }
    let running = 0;
    const points = daily.map((amount, i) => {
      running += amount;
      return { key: String(i), label: format(clock.dayDate(i), "MMM d"), value: running };
    });

    const rate = spent / clock.elapsed;
    return {
      clock,
      count: group.length,
      limit,
      spent,
      points,
      rate,
      projected: spent + rate * (clock.totalDays - clock.elapsed),
      loading: !data,
      truncated: data ? data.total > data.items.length : false,
    };
  }, [first, group, data]);
}

export function PaceCard({ budgets, className }: { budgets: Budget[]; className?: string }) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const counts = PERIODS.map((p) => ({ period: p, count: budgets.filter((b) => b.period === p).length })).filter(
    (p) => p.count > 0,
  );
  // Most budgets first; ties keep monthly ahead of weekly and yearly.
  const busiest = [...counts].sort((a, b) => b.count - a.count)[0]?.period ?? null;
  const [chosen, setChosen] = React.useState<Period | null>(null);
  const period = chosen && counts.some((c) => c.period === chosen) ? chosen : busiest;
  const pace = useBudgetPace(budgets, period);
  const [active, setActive] = React.useState<number | null>(null);

  if (!pace || !period) return null;
  const { clock, limit, spent, points, projected } = pace;
  const left = limit - spent;
  const evenBy = (i: number) => (limit * (i + 1)) / clock.totalDays;
  const perDay = left > 0 ? left / clock.daysLeft : 0;
  const activePoint = active != null ? points[active] : null;

  const readout = activePoint ? (
    (() => {
      const even = evenBy(active!);
      const diff = activePoint.value - even;
      return (
        <>
          <span className="font-medium text-foreground">{activePoint.label}</span>
          <span>
            Spent <Masked className="tabular font-medium text-foreground">{money.compact(activePoint.value)}</Masked>
          </span>
          <span>
            Even pace <Masked className="tabular">{money.compact(even)}</Masked>
          </span>
          <span className={cn("font-medium", diff > 0 ? "text-caution" : "text-positive")}>
            <Masked className="tabular">{money.compact(Math.abs(diff))}</Masked> {diff > 0 ? "over pace" : "under pace"}
          </span>
        </>
      );
    })()
  ) : spent > limit ? (
    <span className="font-medium text-negative">
      Already <Masked className="tabular">{money.compact(spent - limit)}</Masked> over plan with{" "}
      {plural(clock.daysLeft, "day")} to go
    </span>
  ) : clock.daysLeft <= 1 ? (
    <span>Last day of this period</span>
  ) : projected > limit ? (
    <span>
      At this rate you finish near{" "}
      <Masked className="tabular font-medium text-foreground">{money.compact(projected)}</Masked>
      <span className="font-medium text-caution">
        {" "}
        · <Masked className="tabular">{money.compact(projected - limit)}</Masked> over plan
      </span>
    </span>
  ) : (
    <span>
      At this rate you finish near{" "}
      <Masked className="tabular font-medium text-foreground">{money.compact(projected)}</Masked>
      <span className="font-medium text-positive">
        {" "}
        · <Masked className="tabular">{money.compact(limit - projected)}</Masked> under plan
      </span>
    </span>
  );

  return (
    <WidgetCard index={0} label="Spending pace" className={className}>
      <WidgetHeader
        icon={<Gauge />}
        tint="brand"
        title="Spending pace"
        subtitle={`${PERIOD_LABEL[period]} budgets · ${clock.rangeLabel}`}
        action={<PrivacyToggle />}
      />

      {counts.length > 1 ? (
        <Segmented
          size="sm"
          className="mt-4 self-start"
          label="Budget period"
          value={period}
          onChange={(p) => {
            setChosen(p);
            setActive(null);
          }}
          options={counts.map((c) => ({ value: c.period, label: PERIOD_LABEL[c.period], count: c.count }))}
        />
      ) : null}

      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 @lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 min-w-0 @lg:col-span-1">
          <p className="text-xs text-muted-foreground">Spent so far</p>
          <Amount
            value={spent}
            delay={0.2}
            className="mt-0.5 text-[clamp(1.75rem,6cqw,2.25rem)] font-semibold leading-tight tracking-[-0.035em]"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {limit > 0 ? formatPercent(spent / limit, 0) : "—"} of <Masked>{money.compact(limit)}</Masked> planned ·{" "}
            {plural(pace.count, "budget")}
          </p>
        </div>
        <PaceStat
          label={left >= 0 ? "Left to spend" : "Over plan"}
          value={Math.abs(left)}
          sub={`${plural(clock.daysLeft, "day")} left`}
          tone={left < 0 ? "negative" : undefined}
          className="@lg:border-l @lg:pl-4"
        />
        <PaceStat
          label="Safe per day"
          value={perDay}
          sub={
            <>
              Spending <Masked className="tabular">{money.compact(pace.rate)}</Masked>/day so far
            </>
          }
          className="border-l pl-4"
        />
      </div>

      <div
        className="mt-5 flex min-h-[18px] flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
        aria-hidden
      >
        {readout}
      </div>

      <div className="mt-3">
        {pace.loading ? (
          <div className="shimmer h-[200px] rounded-xl" />
        ) : (
          <PaceChart
            points={points}
            totalDays={clock.totalDays}
            limit={limit}
            projected={projected}
            endLabel={format(clock.dayDate(clock.totalDays - 1), "MMM d")}
            height={200}
            activeIndex={active}
            onActiveChange={setActive}
            formatAxis={compact}
            delay={0.25}
            label={`${PERIOD_LABEL[period]} spending against a ${money.compact(limit)} plan`}
            describe={(i) =>
              `${points[i].label}: spent ${money.compact(points[i].value)}, even pace ${money.compact(evenBy(i))}`
            }
          />
        )}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-4 text-[11px] text-muted-foreground">
        <LegendLine label="Spent" />
        <LegendLine label="Even pace" dash="2 3" muted />
        <LegendLine label="Plan" dash="5 3" strong />
        {clock.daysLeft > 1 ? <LegendLine label="Projection" dash="4 3" over={projected > limit} /> : null}
        {pace.truncated ? (
          <span className="basis-full">Chart reads the latest 500 expenses of this period.</span>
        ) : null}
      </div>
    </WidgetCard>
  );
}

function PaceStat({
  label,
  value,
  sub,
  tone,
  className,
}: {
  label: string;
  value: number;
  sub: React.ReactNode;
  tone?: "negative";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 border-border", className)}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <Amount
        value={value}
        delay={0.3}
        className={cn("text-lg font-semibold leading-tight tracking-[-0.02em]", tone === "negative" && "text-negative")}
      />
      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</p>
    </div>
  );
}

function LegendLine({
  label,
  dash,
  muted,
  strong,
  over,
}: {
  label: string;
  dash?: string;
  muted?: boolean;
  strong?: boolean;
  over?: boolean;
}) {
  const stroke = over
    ? "hsl(var(--negative-fill))"
    : muted
      ? "hsl(var(--muted-foreground))"
      : strong
        ? "hsl(var(--foreground) / 0.6)"
        : "hsl(var(--brand))";
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="16" height="6" aria-hidden className="shrink-0">
        <line
          x1="1"
          x2="15"
          y1="3"
          y2="3"
          stroke={stroke}
          strokeWidth={dash ? 1.5 : 2.25}
          strokeDasharray={dash}
          strokeLinecap="round"
        />
      </svg>
      {label}
    </span>
  );
}

/* ── Budget health: every budget's usage around a 100% ring ────────────── */

export function HealthCard({ budgets, className }: { budgets: Budget[]; className?: string }) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const [active, setActive] = React.useState<string | null>(null);
  const counts: Record<Status, number> = { HEALTHY: 0, NEAR_LIMIT: 0, OVER_BUDGET: 0 };
  for (const b of budgets) counts[b.status] += 1;

  const picked = [...budgets]
    .sort((a, b) => b.usage - a.usage)
    .slice(0, 8)
    .sort((a, b) => a.category.name.localeCompare(b.category.name));
  const describe = (b: Budget) =>
    `${b.category.name}: ${formatPercent(b.usage, 0)} used${
      hidden ? "" : `, ${money.compact(b.spent)} of ${money.compact(b.allocated)}`
    }`;
  const axes = picked.map((b) => ({
    key: b.id,
    label: b.category.name,
    value: b.usage,
    color: BUDGET_STATUS[b.status].color,
    description: describe(b),
  }));
  const focus = picked.find((b) => b.id === active) ?? null;
  const inside = counts.HEALTHY + counts.NEAR_LIMIT;

  return (
    <WidgetCard index={1} label="Budget health" className={className}>
      <WidgetHeader
        icon={<RadarIcon />}
        tint="violet"
        title="Budget health"
        subtitle={budgets.length > 8 ? "The 8 most-used budgets" : "How much of each budget is used"}
      />

      {picked.length >= 3 ? (
        <div className="mt-4 flex flex-1 items-center justify-center">
          <Radar
            axes={axes}
            size={240}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.2}
            label="Usage of each budget; the dashed ring is 100%"
          />
        </div>
      ) : (
        <ul className="mt-5 flex-1 space-y-4">
          {picked.map((b, i) => (
            <li key={b.id}>
              <div className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate font-medium">{b.category.name}</span>
                <span className="tabular shrink-0 text-xs text-muted-foreground">{formatPercent(b.usage, 0)}</span>
              </div>
              <BulletBar
                className="mt-2"
                value={b.usage}
                color={BUDGET_STATUS[b.status].color}
                delay={0.2 + i * 0.06}
                label={describe(b)}
              />
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 min-h-[36px] text-center text-xs text-muted-foreground" aria-hidden>
        {focus ? (
          <>
            <p className="truncate text-sm font-semibold text-foreground">{focus.category.name}</p>
            <p className="tabular">
              {formatPercent(focus.usage, 0)} used · <Masked>{money.compact(focus.spent)}</Masked> of{" "}
              <Masked>{money.compact(focus.allocated)}</Masked>
            </p>
          </>
        ) : (
          <>
            <p className="text-sm font-medium text-foreground">
              {inside} of {plural(budgets.length, "budget")} inside the plan
            </p>
            <p>
              {picked.length >= 3 ? "The dashed ring marks 100% of each budget" : "Add more budgets to see the radar"}
            </p>
          </>
        )}
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-border pt-4">
        {(Object.keys(BUDGET_STATUS) as Status[]).map((s) => (
          <div key={s} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: BUDGET_STATUS[s].color }} />
              <span className="truncate">{BUDGET_STATUS[s].label}</span>
            </dt>
            <dd className="tabular mt-0.5 text-lg font-semibold leading-tight">{counts[s]}</dd>
          </div>
        ))}
      </dl>
    </WidgetCard>
  );
}

/* ── Budget cards ──────────────────────────────────────────────────────── */

export function BudgetCard({
  budget: b,
  index,
  onEdit,
  onDelete,
}: {
  budget: Budget;
  index: number;
  onEdit: (b: Budget) => void;
  onDelete: (b: Budget) => void;
}) {
  const money = useMoney();
  const clock = periodClock(b.periodStart, b.periodEnd);
  const allocated = toNumber(b.allocated);
  const spent = toNumber(b.spent);
  const remaining = toNumber(b.remaining);
  const even = allocated * clock.fraction;
  const diff = spent - even;
  const color = BUDGET_STATUS[b.status].color;
  const delay = Math.min(index, 12) * 0.035;
  const named = b.name.trim() && b.name.trim().toLowerCase() !== b.category.name.trim().toLowerCase();

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
      transition={{ type: "spring", stiffness: 280, damping: 30, delay }}
      className="surface flex list-none flex-col p-5 @container"
    >
      <div className="flex items-start gap-3">
        <CategoryChip name={b.category.name} color={b.category.color} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{b.category.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {named ? `${b.name} · ` : ""}
            {PERIOD_LABEL[b.period]} · {clock.rangeLabel}
          </p>
        </div>
        <StatusPill status={b.status} />
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-muted-foreground">Spent</p>
          <Amount
            value={b.spent}
            delay={0.15 + delay}
            className="text-[clamp(1.375rem,9cqw,1.625rem)] font-semibold leading-tight tracking-[-0.03em]"
          />
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-muted-foreground">Budget</p>
          <Masked className="tabular block text-sm font-semibold">{money.compact(allocated)}</Masked>
          <p className="tabular text-[11px] text-muted-foreground">{formatPercent(b.usage, 0)} used</p>
        </div>
      </div>

      <BulletBar
        className="mt-4"
        value={b.usage}
        marker={clock.fraction}
        color={color}
        delay={0.2 + delay}
        label={`${b.category.name}: ${formatPercent(b.usage, 0)} of the budget used, ${formatPercent(clock.fraction, 0)} of the period gone`}
      />
      <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="inline-block h-2.5 w-[3px] shrink-0 rounded-full bg-foreground" aria-hidden />
        <span className="truncate">
          Even pace by today <Masked className="tabular">{money.compact(even)}</Masked>
          {Math.abs(diff) >= 0.005 ? (
            <span className={cn("font-medium", diff > 0 ? "text-caution" : "text-positive")}>
              {" "}
              · <Masked className="tabular">{money.compact(Math.abs(diff))}</Masked>{" "}
              {diff > 0 ? "over pace" : "under pace"}
            </span>
          ) : null}
        </span>
      </p>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <p className="min-w-0 truncate text-xs text-muted-foreground">
            {remaining >= 0 ? (
              <>
                <Masked className="tabular font-medium text-foreground">{money.compact(remaining)}</Masked> left
                {remaining > 0 && clock.daysLeft > 0 ? (
                  <>
                    {" "}
                    · <Masked className="tabular">{money.compact(remaining / clock.daysLeft)}</Masked>/day for{" "}
                    {plural(clock.daysLeft, "day")}
                  </>
                ) : null}
              </>
            ) : (
              <span className="font-medium text-negative">
                Over by <Masked className="tabular">{money.compact(-remaining)}</Masked>
              </span>
            )}
          </p>
          <div className="flex shrink-0 gap-0.5">
            <IconAction label="Edit budget" onClick={() => onEdit(b)} icon={<Pencil />} />
            <IconAction label="Delete budget" onClick={() => onDelete(b)} icon={<Trash2 />} destructive />
          </div>
        </div>
      </div>
    </motion.li>
  );
}

type Filter = "ALL" | Status;

export function BudgetGrid({
  budgets,
  onEdit,
  onDelete,
}: {
  budgets: Budget[];
  onEdit: (b: Budget) => void;
  onDelete: (b: Budget) => void;
}) {
  const [filter, setFilter] = React.useState<Filter>("ALL");
  const count = (s: Status) => budgets.filter((b) => b.status === s).length;
  const shown = budgets.filter((b) => filter === "ALL" || b.status === filter).sort((a, b) => b.usage - a.usage);

  return (
    <section className="space-y-3" aria-labelledby="budget-list-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="budget-list-title" className="text-sm font-semibold">
          All budgets
          <span className="tabular ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {budgets.length}
          </span>
        </h3>
        <Segmented
          size="sm"
          label="Show budgets"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "ALL", label: "All" },
            { value: "OVER_BUDGET", label: "Over", count: count("OVER_BUDGET") },
            {
              value: "NEAR_LIMIT",
              label: (
                <>
                  <span className="sm:hidden">Near</span>
                  <span className="hidden sm:inline">Near limit</span>
                </>
              ),
              count: count("NEAR_LIMIT"),
            },
            { value: "HEALTHY", label: "Healthy", count: count("HEALTHY") },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <p className="surface px-5 py-8 text-center text-sm text-muted-foreground">
          {filter === "ALL"
            ? "No budgets yet."
            : `No budgets are ${BUDGET_STATUS[filter].label.toLowerCase()} right now.`}
        </p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <AnimatePresence>
            {shown.map((b, i) => (
              <BudgetCard key={b.id} budget={b} index={i} onEdit={onEdit} onDelete={onDelete} />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/* ── Categories ────────────────────────────────────────────────────────── */

export function CategoryList({
  categories,
  budgets,
  onEdit,
  onDelete,
  emptyAction,
}: {
  categories: Category[];
  budgets: Budget[];
  onEdit: (c: Category) => void;
  onDelete: (c: Category) => void;
  emptyAction: React.ReactNode;
}) {
  const money = useMoney();
  const byCategory = new Map<string, Budget>();
  for (const b of budgets) if (!byCategory.has(b.category.id)) byCategory.set(b.category.id, b);
  const expense = categories.filter((c) => c.kind === "EXPENSE");
  const income = categories.filter((c) => c.kind === "INCOME");
  const covered = expense.filter((c) => byCategory.has(c.id)).length;
  const groups = [
    { key: "EXPENSE", title: "Expense", items: expense },
    { key: "INCOME", title: "Income", items: income },
  ].filter((g) => g.items.length > 0);

  return (
    <WidgetCard index={0} label="All categories">
      <WidgetHeader
        icon={<Tag />}
        tint="teal"
        title="All categories"
        subtitle="Used to label transactions and group budgets"
        action={
          categories.length > 0 ? (
            <span className="tabular rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              {categories.length}
            </span>
          ) : null
        }
      />

      {categories.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<Tag />}
          title="No categories yet"
          description="Add categories to label income and expense transactions."
          action={emptyAction}
          className="mt-2"
        />
      ) : (
        <>
          {expense.length > 0 ? (
            <div className="mt-5 rounded-2xl bg-muted/60 p-4">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-xs font-medium">Budget coverage</p>
                <p className="tabular text-[11px] text-muted-foreground">
                  {covered} of {plural(expense.length, "expense category", "expense categories")}
                </p>
              </div>
              <Meter
                className="mt-2.5 bg-background"
                value={covered / expense.length}
                color="hsl(var(--viz-5))"
                delay={0.2}
                label={`${covered} of ${expense.length} expense categories have a budget`}
              />
            </div>
          ) : null}

          <div className="mt-5 space-y-6">
            {groups.map((g) => (
              <section key={g.key} className="space-y-3" aria-labelledby={`cat-${g.key}`}>
                <div className="flex items-center gap-2.5">
                  <h4 id={`cat-${g.key}`} className="text-sm font-medium">
                    {g.title}
                  </h4>
                  <span className="tabular rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {g.items.length}
                  </span>
                  <span className="h-px flex-1 bg-border" aria-hidden />
                </div>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {g.items.map((c, i) => {
                    const budget = byCategory.get(c.id);
                    return (
                      <motion.li
                        key={c.id}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ type: "spring", stiffness: 320, damping: 32, delay: Math.min(i, 14) * 0.025 }}
                        className="flex min-w-0 items-center gap-3 rounded-2xl border border-border px-3 py-2.5 transition-colors hover:bg-muted/50"
                      >
                        <CategoryChip name={c.name} color={c.color} size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{c.name}</p>
                          {budget ? (
                            <>
                              <p className="truncate text-[11px] text-muted-foreground">
                                <Masked className="tabular">{money.compact(budget.allocated)}</Masked>{" "}
                                {PERIOD_LABEL[budget.period].toLowerCase()} · {formatPercent(budget.usage, 0)} used
                              </p>
                              <Meter
                                className="mt-1.5"
                                height={3}
                                value={budget.usage}
                                color={BUDGET_STATUS[budget.status].color}
                                delay={0.25 + Math.min(i, 14) * 0.025}
                              />
                            </>
                          ) : (
                            <p className="truncate text-[11px] text-muted-foreground">
                              {c.kind === "EXPENSE" ? "No budget" : "Income category"}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-0.5">
                          <IconAction label="Edit" onClick={() => onEdit(c)} icon={<Pencil />} />
                          <IconAction label="Delete" onClick={() => onDelete(c)} icon={<Trash2 />} destructive />
                        </div>
                      </motion.li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </WidgetCard>
  );
}
