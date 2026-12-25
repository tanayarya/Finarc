"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, CalendarDays, Gauge, Grid3x3, Scale, X, GitCompareArrows } from "lucide-react";
import { Amount, Masked, Num, PrivacyToggle, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { FlowBars } from "@/components/charts/flow-bars";
import { HalfGauge } from "@/components/charts/half-gauge";
import { Waffle, waffleCounts, type WaffleItem } from "@/components/charts/waffle";
import { Dumbbell, type DumbbellRow } from "@/components/charts/dumbbell";
import { CalendarHeatmap } from "@/components/charts/calendar-heatmap";
import { ColumnBars } from "@/components/charts/column-bars";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import {
  BUCKET,
  SAVINGS_TARGET,
  changeOf,
  num,
  percent,
  signedPercent,
  signedPoints,
  type CashflowData,
  type ComparisonData,
  type Period,
  type ReportData,
} from "./report-data";

/* ── Shared bits ─────────────────────────────────────────────────────────── */

/** A small "+12% vs last month" chip, green when the move is good news. */
export function DeltaChip({ text, better, className }: { text: string; better: boolean | null; className?: string }) {
  const Icon = better == null ? null : text.startsWith("−") ? ArrowDownRight : ArrowUpRight;
  return (
    <span
      className={cn(
        "tabular inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full px-2 text-[11px] font-semibold",
        better == null
          ? "bg-muted text-muted-foreground"
          : better
            ? "bg-positive-fill/15 text-positive"
            : "bg-negative-fill/15 text-negative",
        className,
      )}
    >
      {Icon ? <Icon className="h-3 w-3" aria-hidden /> : null}
      {text}
    </span>
  );
}

export function Fact({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 truncate text-sm font-semibold">{value}</dd>
    </div>
  );
}

/** Whether the comparison loaded is for the range on screen (it lags a beat after the range changes). */
export const comparable = (data: ReportData, comparison?: ComparisonData): comparison is ComparisonData =>
  !!comparison && comparison.current.from === data.range.from && comparison.current.to === data.range.to;

/* ── Net saved: the period at a glance ───────────────────────────────────── */

export function PeriodCard({
  data,
  comparison,
  periods,
  daily,
  index = 0,
  className,
}: {
  data: ReportData;
  comparison?: ComparisonData;
  periods: Period[];
  daily: boolean;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const [hover, setHover] = React.useState<number | null>(null);
  const [pinned, setPinned] = React.useState<number | null>(null);

  // The chart stops at today: future days would only flatten the running net.
  const shown = React.useMemo(() => {
    const past = periods.filter((p) => p.past);
    return past.length > 0 ? past : periods;
  }, [periods]);

  React.useEffect(() => {
    setHover(null);
    setPinned(null);
  }, [shown.length, data.range.label]);

  const active = hover ?? pinned;
  const point = active != null ? shown[active] : null;
  const income = point ? point.income : num(data.totals.income);
  const expense = point ? point.expense : num(data.totals.expense);
  const net = income - expense;
  const heading = point ? point.label : data.range.label;

  const prev = comparable(data, comparison) ? comparison.previous : null;
  const netChange = prev ? changeOf(num(data.totals.net), num(prev.net)) : null;
  const incomeChange = prev ? changeOf(num(data.totals.income), num(prev.income)) : null;
  const expenseChange = prev ? changeOf(num(data.totals.expense), num(prev.expense)) : null;

  const elapsed = periods.filter((p) => p.past).length;
  const progress =
    elapsed > 0 && elapsed < periods.length
      ? `${daily ? "Day" : "Month"} ${elapsed} of ${periods.length}`
      : data.range.label;

  return (
    <WidgetCard index={index} label="Net saved" className={className}>
      <WidgetHeader
        icon={<Scale />}
        tint="positive"
        title="Net saved"
        subtitle={prev ? `${progress} · against ${prev.label.toLowerCase()}` : progress}
        action={
          <div className="flex items-center gap-1.5">
            <AnimatePresence>
              {pinned != null ? (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  onClick={() => setPinned(null)}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-muted pl-2.5 pr-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Show total
                  <X className="h-3.5 w-3.5" />
                </motion.button>
              ) : null}
            </AnimatePresence>
            <PrivacyToggle />
          </div>
        }
      />

      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="min-w-0 flex-1 basis-[220px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={heading}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="truncate text-xs text-muted-foreground"
            >
              {point ? `Net · ${heading}` : "Income left after spending"}
            </motion.p>
          </AnimatePresence>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Amount
              value={net}
              notation="standard"
              signDisplay="exceptZero"
              delay={0.2 + index * 0.06}
              className={cn(
                "text-[clamp(1.75rem,6cqw,2.5rem)] font-semibold leading-tight tracking-[-0.03em]",
                net >= 0 ? "text-positive" : "text-negative",
              )}
            />
            {!point && netChange ? (
              <DeltaChip
                text={signedPercent(netChange.pct)}
                better={netChange.delta === 0 ? null : netChange.delta > 0}
              />
            ) : null}
          </div>
        </div>
        <dl className="grid min-w-0 grid-cols-2 gap-x-6 gap-y-3 @md:flex @md:flex-wrap">
          <Figure
            label="Income"
            color="hsl(var(--positive-fill))"
            value={income}
            change={!point && incomeChange ? signedPercent(incomeChange.pct) : null}
            better={incomeChange && incomeChange.delta !== 0 ? incomeChange.delta > 0 : null}
          />
          <Figure
            label="Spent"
            color="hsl(var(--negative-fill))"
            value={expense}
            change={!point && expenseChange ? signedPercent(expenseChange.pct) : null}
            better={expenseChange && expenseChange.delta !== 0 ? expenseChange.delta < 0 : null}
          />
        </dl>
      </div>

      <div className="mt-5">
        {shown.length === 0 ? (
          <EmptyState bare size="compact" art="chart" icon={<Scale />} title="Nothing to chart yet" />
        ) : (
          <FlowBars
            data={shown.map((p) => ({ label: p.label, income: p.income, expense: p.expense }))}
            visible={{ income: true, expense: true, trend: true }}
            activeIndex={active}
            pinnedIndex={pinned}
            onHover={setHover}
            onPin={setPinned}
            formatTick={compact}
            describe={(i) => {
              const p = shown[i];
              return `${p.label}: income ${money.format(p.income)}, spending ${money.format(p.expense)}, net ${money.format(p.net)}`;
            }}
            height={220}
            delay={0.25 + index * 0.06}
            label={`Income and spending for ${data.range.label}`}
          />
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-positive-fill" />
          Income
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-negative-fill" />
          Spending
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-0.5 w-3 rounded-full bg-brand" />
          Running net
        </li>
      </ul>
    </WidgetCard>
  );
}

function Figure({
  label,
  color,
  value,
  change,
  better,
}: {
  label: string;
  color: string;
  value: number;
  change: string | null;
  better: boolean | null;
}) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} aria-hidden />
        {label}
      </dt>
      <dd className="mt-0.5 flex items-baseline gap-1.5">
        <Amount value={value} notation="standard" rollIn={false} className="text-sm font-semibold" />
        {change ? (
          <span
            className={cn(
              "tabular text-[11px]",
              better == null ? "text-muted-foreground" : better ? "text-positive" : "text-negative",
            )}
          >
            {change}
          </span>
        ) : null}
      </dd>
    </div>
  );
}

/* ── Savings rate gauge ──────────────────────────────────────────────────── */

export function SavingsRateCard({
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
  const income = num(data.totals.income);
  const net = num(data.totals.net);
  const rate = data.totals.savingsRate;
  const hasIncome = income > 0;
  const tone =
    rate >= SAVINGS_TARGET
      ? "hsl(var(--positive-fill))"
      : rate >= 0
        ? "hsl(var(--caution-fill))"
        : "hsl(var(--negative-fill))";
  const prev = comparable(data, comparison) ? comparison.previous : null;
  const pointsChange = prev ? rate - prev.savingsRate : null;
  const delay = 0.3 + index * 0.06;

  const verdict = !hasIncome
    ? "No income recorded in this range"
    : rate >= SAVINGS_TARGET
      ? "Above the 20% healthy line"
      : rate >= 0
        ? "Below the 20% healthy line"
        : "Spending ran ahead of income";

  return (
    <WidgetCard index={index} label="Savings rate" className={className}>
      <WidgetHeader icon={<Gauge />} tint="teal" title="Savings rate" subtitle="Share of income you kept" />

      <div className="flex flex-1 items-center py-5">
        <div className="relative mx-auto w-full max-w-[260px]">
          <HalfGauge
            value={hasIncome ? Math.max(0, Math.min(1, rate)) : 0}
            color={tone}
            marker={SAVINGS_TARGET}
            delay={delay}
          />
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
            {hasIncome ? (
              <span className="text-[36px] font-semibold leading-none tracking-[-0.03em]">
                <Num
                  value={rate * 100}
                  format={{ maximumFractionDigits: 1, minimumFractionDigits: 1 }}
                  suffix="%"
                  delay={delay}
                />
              </span>
            ) : (
              <span className="text-3xl font-semibold tracking-tight">—</span>
            )}
            <span className="mt-1 text-xs text-muted-foreground">{verdict}</span>
          </div>
        </div>
      </div>

      <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-border/70 pt-4">
        <Fact label="Kept" value={<Masked>{hasIncome ? <AmountText value={Math.max(0, net)} /> : "—"}</Masked>} />
        <Fact
          label={prev ? prev.label : "Target"}
          value={
            prev && pointsChange != null ? (
              <span className="flex items-baseline gap-1.5">
                {percent(prev.savingsRate, 1)}
                <span className={cn("text-[11px] font-medium", pointsChange >= 0 ? "text-positive" : "text-negative")}>
                  {signedPoints(pointsChange)}
                </span>
              </span>
            ) : (
              "20%"
            )
          }
        />
      </dl>
    </WidgetCard>
  );
}

function AmountText({ value }: { value: number }) {
  const money = useMoney();
  return <>{money.compact(value)}</>;
}

/* ── Every ₹100 earned ───────────────────────────────────────────────────── */

export function IncomeSplitCard({
  cashflow,
  index = 0,
  className,
}: {
  cashflow?: CashflowData;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const s = cashflow?.summary;
  const outflow = s ? s.expenses + s.debt + s.investments : 0;
  const overspent = s ? Math.max(0, outflow - s.income) : 0;

  const items: WaffleItem[] = s
    ? [
        { key: "spent", label: BUCKET.spent.label, value: s.expenses, color: BUCKET.spent.color },
        { key: "debt", label: BUCKET.debt.label, value: s.debt, color: BUCKET.debt.color },
        { key: "invested", label: BUCKET.invested.label, value: s.investments, color: BUCKET.invested.color },
        { key: "kept", label: BUCKET.kept.label, value: s.retained, color: BUCKET.kept.color },
      ].filter((i) => i.value > 0)
    : [];
  const counts = waffleCounts(items);
  const unit =
    money
      .format(100)
      .replace(/[\d.,\s]+$/u, "")
      .trim() || "";
  const base = s && s.income > 0 && overspent === 0 ? `Every ${unit}100 you earned` : "Every 100 parts of what left";

  return (
    <WidgetCard index={index} label="Where income went" className={className}>
      <WidgetHeader icon={<Grid3x3 />} tint="violet" title="Where income went" subtitle={base} />

      {!s ? (
        <div className="shimmer mt-5 h-[200px] rounded-2xl" />
      ) : items.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<Grid3x3 />}
          title="No money moved"
          description="Income and spending in this range will fill the grid."
          className="mt-4"
        />
      ) : (
        <div className="mt-5 flex flex-1 flex-col gap-5 @[300px]:flex-row @[300px]:items-center">
          <Waffle
            items={items}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.25 + index * 0.06}
            label="Each square is one part in a hundred"
            className="mx-auto w-full max-w-[200px] shrink-0 @[300px]:mx-0 @[300px]:w-[46%]"
          />
          <ul className="min-w-0 flex-1 space-y-1" onPointerLeave={() => setActive(null)}>
            {items.map((item, i) => (
              <li key={item.key}>
                <button
                  type="button"
                  onPointerEnter={() => setActive(item.key)}
                  onFocus={() => setActive(item.key)}
                  onBlur={() => setActive(null)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active === item.key ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: item.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium leading-tight">{item.label}</span>
                    <Masked className="tabular block truncate text-[11px] leading-tight text-muted-foreground">
                      {money.format(item.value)}
                    </Masked>
                  </span>
                  <span className="tabular text-[15px] font-semibold">{counts[i]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {overspent > 0 ? (
        <p className="mt-4 rounded-xl bg-negative-fill/10 px-3 py-2 text-xs text-negative">
          Outgoings were <Masked className="tabular font-semibold">{money.format(overspent)}</Masked> more than income.
        </p>
      ) : null}
    </WidgetCard>
  );
}

/* ── This period against the last ────────────────────────────────────────── */

export function VersusCard({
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
    const c = comparison.current;
    const p = comparison.previous;
    const make = (key: string, label: string, cur: number, prev: number, higherIsBetter: boolean): DumbbellRow => {
      const { delta, pct } = changeOf(cur, prev);
      return {
        key,
        label,
        sublabel: `was ${compact(prev)}`,
        previous: prev,
        current: cur,
        display: compact(cur),
        change: signedPercent(pct),
        better: delta === 0 ? null : higherIsBetter ? delta > 0 : delta < 0,
      };
    };
    const rateDelta = c.savingsRate - p.savingsRate;
    return [
      make("income", "Income", num(c.income), num(p.income), true),
      make("expense", "Spending", num(c.expense), num(p.expense), false),
      make("net", "Net saved", num(c.net), num(p.net), true),
      {
        key: "rate",
        label: "Savings rate",
        sublabel: `was ${percent(p.savingsRate, 1)}`,
        previous: p.savingsRate,
        current: c.savingsRate,
        display: percent(c.savingsRate, 1),
        change: signedPoints(rateDelta),
        better: Math.abs(rateDelta) < 0.0005 ? null : rateDelta > 0,
      },
    ];
  }, [comparison, compact]);

  return (
    <WidgetCard index={index} label="Against last period" className={className}>
      <WidgetHeader
        icon={<GitCompareArrows />}
        tint="sky"
        title="Against last period"
        subtitle={
          comparison ? `${comparison.current.label} against ${comparison.previous.label.toLowerCase()}` : "Loading…"
        }
      />
      {!comparison ? (
        <div className="shimmer mt-5 h-[200px] rounded-2xl" />
      ) : (
        <>
          <Dumbbell
            rows={rows}
            scale="row"
            delay={0.3 + index * 0.06}
            label="Each figure now against the period before"
            className="-mx-2 mt-4"
          />
          <div
            className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-4 text-[11px] text-muted-foreground"
            aria-hidden
          >
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-2 border-muted-foreground/70 bg-card" />
              Before
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-foreground" />
              Now
            </span>
          </div>
        </>
      )}
    </WidgetCard>
  );
}

/* ── When the money went out ─────────────────────────────────────────────── */

export function RhythmCard({
  periods,
  daily,
  index = 0,
  className,
}: {
  periods: Period[];
  daily: boolean;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const past = React.useMemo(() => periods.filter((p) => p.past), [periods]);

  React.useEffect(() => setActive(null), [periods]);

  const activeCount = past.filter((p) => p.expense > 0).length;
  const total = past.reduce((s, p) => s + p.expense, 0);
  const biggest = past.reduce<Period | null>((m, p) => (p.expense > (m?.expense ?? 0) ? p : m), null);
  const focus = active ? past.find((p) => p.key === active) : null;
  const unit = daily ? "day" : "month";

  return (
    <WidgetCard index={index} label="When you spent" className={className}>
      <WidgetHeader
        icon={<CalendarDays />}
        tint="coral"
        title="When you spent"
        subtitle={daily ? "Spending by day, darker is more" : "Spending by month"}
      />
      <div className="mt-3 min-h-[20px] text-xs text-muted-foreground" aria-live="polite">
        {focus ? (
          <>
            <span className="font-medium text-foreground">{focus.label}</span> ·{" "}
            <Masked className="tabular font-semibold text-foreground">{money.format(focus.expense)}</Masked>
          </>
        ) : biggest ? (
          <>
            Biggest {unit} <span className="font-medium text-foreground">{biggest.label}</span> ·{" "}
            <Masked className="tabular">{money.format(biggest.expense)}</Masked>
          </>
        ) : (
          "No spending in this range"
        )}
      </div>
      <div className="mt-3 flex-1">
        {past.length === 0 || total === 0 ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<CalendarDays />}
            title="A quiet stretch"
            description="No spending was recorded in this range."
          />
        ) : daily ? (
          <CalendarHeatmap
            days={past.map((p) => ({
              key: p.key,
              value: p.expense,
              description: `${p.label}: ${p.expense > 0 ? money.format(p.expense) : "no spending"}`,
            }))}
            color="hsl(var(--negative-fill))"
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3 + index * 0.06}
            label="Spending by day"
          />
        ) : (
          <ColumnBars
            items={past.map((p) => ({
              key: p.key,
              label: p.label.slice(0, 3),
              value: p.expense,
              description: `${p.label}: ${money.format(p.expense)}`,
            }))}
            color="hsl(var(--negative-fill))"
            height={170}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3 + index * 0.06}
            label="Spending by month"
          />
        )}
      </div>
      {past.length > 0 && total > 0 ? (
        <dl className="mt-auto grid grid-cols-3 gap-3 pt-5">
          <Fact label={`Spending ${unit}s`} value={`${activeCount} of ${past.length}`} />
          <Fact
            label={`Per spending ${unit}`}
            value={<Masked>{money.compact(activeCount ? total / activeCount : 0)}</Masked>}
          />
          <Fact label={`Per ${unit}, average`} value={<Masked>{money.compact(total / past.length)}</Masked>} />
        </dl>
      ) : null}
    </WidgetCard>
  );
}
