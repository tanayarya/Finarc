"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { BarChart3, X } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Amount, toNumber, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { FlowBars, type FlowSeriesVisibility } from "@/components/charts/flow-bars";
import { cn } from "@/lib/utils";

type SeriesKey = keyof FlowSeriesVisibility;

const LEGEND: Array<{ key: SeriesKey; label: string; color: string }> = [
  { key: "income", label: "Income", color: "hsl(var(--positive-fill))" },
  { key: "expense", label: "Spending", color: "hsl(var(--negative-fill))" },
  { key: "trend", label: "Running net", color: "hsl(var(--brand))" },
];

export function CashFlowCard({
  series,
  summary,
  rangeLabel,
  index = 0,
  className,
}: {
  series: DashboardData["series"];
  summary: DashboardData["summary"];
  rangeLabel: string;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const [hover, setHover] = React.useState<number | null>(null);
  const [pinned, setPinned] = React.useState<number | null>(null);
  const [visible, setVisible] = React.useState<FlowSeriesVisibility>({ income: true, expense: true, trend: true });

  // A new range brings new periods; drop any selection from the old one.
  React.useEffect(() => {
    setHover(null);
    setPinned(null);
  }, [series.length, rangeLabel]);

  const active = hover ?? pinned;
  const point = active != null ? series[active] : null;
  const income = point ? point.income : toNumber(summary.income);
  const expense = point ? point.expense : toNumber(summary.expense);
  const net = income - expense;
  const heading = point ? point.date : rangeLabel;

  const runningAt = React.useMemo(() => {
    let sum = 0;
    return series.map((p) => (sum += p.income - p.expense));
  }, [series]);

  const toggle = (key: SeriesKey) =>
    setVisible((current) => {
      const next = { ...current, [key]: !current[key] };
      return next.income || next.expense || next.trend ? next : current;
    });

  const data = React.useMemo(
    () => series.map((p) => ({ label: p.date, income: p.income, expense: p.expense })),
    [series]
  );

  return (
    <WidgetCard index={index} label="Cash flow" className={className}>
      <WidgetHeader
        icon={<BarChart3 />}
        tint="brand"
        title="Cash flow"
        subtitle="Money in against money out"
        action={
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
        }
      />

      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1 basis-[200px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={heading}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.14 }}
              className="truncate text-xs text-muted-foreground"
            >
              Net · {heading}
            </motion.p>
          </AnimatePresence>
          <Amount
            value={net}
            signDisplay="exceptZero"
            delay={0.2 + index * 0.06}
            className={cn(
              "mt-0.5 text-[clamp(1.5rem,5cqw,2rem)] font-semibold leading-tight tracking-[-0.025em]",
              net >= 0 ? "text-positive" : "text-negative"
            )}
          />
        </div>
        <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
          <Figure label="In" color="hsl(var(--positive-fill))" value={income} />
          <Figure label="Out" color="hsl(var(--negative-fill))" value={expense} />
          {visible.trend && active != null ? (
            <Figure label="Running" color="hsl(var(--brand))" value={runningAt[active]} signed />
          ) : null}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Series">
        {LEGEND.map((item) => {
          const on = visible[item.key];
          return (
            <motion.button
              key={item.key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(item.key)}
              whileTap={{ scale: 0.93 }}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                on ? "bg-muted text-foreground" : "text-muted-foreground ring-1 ring-inset ring-border hover:text-foreground"
              )}
            >
              <motion.span
                className="h-2 w-2 rounded-full"
                style={{ background: item.color }}
                animate={{ scale: on ? 1 : 0.55, opacity: on ? 1 : 0.45 }}
              />
              {item.label}
            </motion.button>
          );
        })}
      </div>

      <div className="mt-3">
        <FlowBars
          data={data}
          visible={visible}
          activeIndex={active}
          pinnedIndex={pinned}
          onHover={setHover}
          onPin={setPinned}
          formatTick={compact}
          describe={(i) => {
            const p = series[i];
            return `${p.date}: income ${money.format(p.income)}, spending ${money.format(p.expense)}, net ${money.format(p.net)}`;
          }}
          height={230}
          delay={0.25 + index * 0.06}
          label={`Cash flow for ${rangeLabel}`}
        />
      </div>
    </WidgetCard>
  );
}

function Figure({ label, color, value, signed }: { label: string; color: string; value: number; signed?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} aria-hidden />
        {label}
      </p>
      <Amount
        value={value}
        notation="standard"
        signDisplay={signed ? "exceptZero" : "auto"}
        rollIn={false}
        className="mt-0.5 text-sm font-semibold"
      />
    </div>
  );
}
