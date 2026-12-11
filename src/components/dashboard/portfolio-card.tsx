"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, Landmark, TrendingUp } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Amount, Masked, useMoney } from "@/components/kit/money";
import { EmptyNote, WidgetCard, WidgetHeader, WidgetLink } from "@/components/kit/widget";
import { ArcChart } from "@/components/charts/arc-chart";
import { cn } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  STOCK: "Stocks",
  MUTUAL_FUND: "Mutual funds",
  BOND: "Bonds",
  FIXED_DEPOSIT: "Fixed deposits",
  PROVIDENT_FUND: "Provident fund",
  COMMODITY: "Commodities",
};
const TYPE_COLORS: Record<string, string> = {
  STOCK: "hsl(var(--viz-1))",
  MUTUAL_FUND: "hsl(var(--viz-5))",
  BOND: "hsl(var(--viz-4))",
  FIXED_DEPOSIT: "hsl(var(--viz-2))",
  PROVIDENT_FUND: "hsl(var(--viz-3))",
  COMMODITY: "hsl(var(--viz-6))",
};

/** "PROVIDENT_FUND" → "Provident fund" for any type we have no label for. */
function humanize(key: string) {
  const text = key.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function PortfolioCard({
  portfolio,
  index = 0,
  className,
}: {
  portfolio: DashboardData["portfolio"];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);

  if (portfolio.holdingsCount === 0) {
    return (
      <WidgetCard index={index} label="Investments" className={className}>
        <WidgetHeader icon={<Landmark />} tint="teal" title="Investments" subtitle="Your portfolio at a glance" />
        <EmptyNote
          className="mt-5"
          title="No holdings yet"
          description="Add stocks, mutual funds, bonds, or FDs to see your portfolio here."
          action={
            <Link href="/investments" className="text-xs font-medium text-brand hover:underline">
              Go to investments
            </Link>
          }
        />
      </WidgetCard>
    );
  }

  const positive = portfolio.totalPnl >= 0;
  const segments = Object.entries(portfolio.byType)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([type, value], i) => ({
      key: type,
      label: TYPE_LABELS[type] ?? humanize(type),
      value,
      color: TYPE_COLORS[type] ?? `hsl(var(--viz-${(i % 8) + 1}))`,
    }));
  const focus = segments.find((s) => s.key === active) ?? null;
  const share = (value: number) => (portfolio.totalCurrentValue > 0 ? value / portfolio.totalCurrentValue : 0);

  return (
    <WidgetCard index={index} label="Investments" className={className}>
      <WidgetHeader
        icon={<TrendingUp />}
        tint="positive"
        title="Investments"
        subtitle={`${portfolio.holdingsCount} holding${portfolio.holdingsCount === 1 ? "" : "s"}`}
        action={<WidgetLink href="/investments">Open</WidgetLink>}
      />

      <div className="mt-5 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Current value</p>
          <Amount
            value={portfolio.totalCurrentValue}
            delay={0.25 + index * 0.06}
            className="mt-0.5 text-[clamp(1.375rem,7cqw,1.875rem)] font-semibold tracking-[-0.025em]"
          />
        </div>
        <span
          className={cn(
            "tabular inline-flex shrink-0 items-center gap-0.5 rounded-full py-1 pl-1.5 pr-2.5 text-xs font-semibold",
            positive ? "bg-positive-fill/15 text-positive" : "bg-negative-fill/15 text-negative"
          )}
        >
          {positive ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
          {positive ? "+" : ""}
          {portfolio.totalPnlPercent.toFixed(2)}%
        </span>
      </div>
      <p className="mt-1 truncate text-xs text-muted-foreground">
        Invested <Masked>{money.format(portfolio.totalInvested)}</Masked> · P&amp;L{" "}
        <Masked className={positive ? "text-positive" : "text-negative"}>
          {positive ? "+" : ""}
          {money.format(portfolio.totalPnl)}
        </Masked>
      </p>

      {/* Invested vs current value on one scale: the gap is the gain. */}
      <div className="mt-5 space-y-2" role="img" aria-label="Invested compared with current value">
        <CompareBar
          label="Invested"
          value={portfolio.totalInvested}
          max={Math.max(portfolio.totalInvested, portfolio.totalCurrentValue)}
          color="hsl(var(--muted-foreground) / 0.45)"
          delay={0.3 + index * 0.06}
        />
        <CompareBar
          label="Current"
          value={portfolio.totalCurrentValue}
          max={Math.max(portfolio.totalInvested, portfolio.totalCurrentValue)}
          color={positive ? "hsl(var(--positive-fill))" : "hsl(var(--negative-fill))"}
          delay={0.38 + index * 0.06}
        />
      </div>

      {/* Narrow cards stack the donut over its legend; wide ones sit side by side. */}
      <div className="mt-6 flex flex-1 flex-col items-center gap-5 @[520px]:flex-row @[520px]:items-center @[520px]:gap-8">
        <div className="w-full max-w-[184px] shrink-0">
          <ArcChart
            segments={segments}
            sweep={360}
            thickness={14}
            gap={4}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3 + index * 0.06}
            label="Allocation by asset type"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={focus?.key ?? "all"}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col items-center"
              >
                <span className="tabular text-xl font-semibold leading-none">
                  {focus ? `${Math.round(share(focus.value) * 100)}%` : segments.length}
                </span>
                <span className="mt-1 max-w-[96px] truncate text-[11px] text-muted-foreground">
                  {focus ? focus.label : segments.length === 1 ? "asset type" : "asset types"}
                </span>
              </motion.div>
            </AnimatePresence>
          </ArcChart>
        </div>
        <ul className="w-full min-w-0 flex-1 space-y-0.5" onPointerLeave={() => setActive(null)}>
          {segments.map((segment) => (
            <li
              key={segment.key}
              onPointerEnter={() => setActive(segment.key)}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2 py-2 text-sm transition-[background-color,opacity]",
                active === segment.key && "bg-muted",
                active && active !== segment.key && "opacity-50"
              )}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: segment.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate font-medium">{segment.label}</span>
              <Masked className="tabular shrink-0 text-xs text-muted-foreground">{money.compact(segment.value)}</Masked>
              <span className="tabular w-12 shrink-0 text-right text-xs font-semibold">
                {(share(segment.value) * 100).toFixed(1)}%
              </span>
            </li>
          ))}
        </ul>
      </div>
    </WidgetCard>
  );
}

function CompareBar({
  label,
  value,
  max,
  color,
  delay,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  delay: number;
}) {
  const money = useMoney();
  const width = max > 0 ? Math.max(0.02, value / max) : 0;
  return (
    <div className="flex items-center gap-3 text-xs">
      <span className="w-14 shrink-0 text-muted-foreground">{label}</span>
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="h-full rounded-full"
          style={{ background: color, transformOrigin: "left" }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: width }}
          transition={{ type: "spring", stiffness: 90, damping: 18, delay }}
        />
      </div>
      <Masked className="tabular w-16 shrink-0 text-right font-medium">{money.compact(value)}</Masked>
    </div>
  );
}
