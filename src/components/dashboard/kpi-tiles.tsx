"use client";

import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, CreditCard, PiggyBank } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Amount, toNumber } from "@/components/kit/money";
import { DeltaPill, IconChip, WidgetCard, type Tint } from "@/components/kit/widget";
import { Sparkline } from "@/components/charts/sparkline";
import { Meter } from "@/components/charts/meter";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

export function KpiTiles({
  data,
  incomeDelta,
  expenseDelta,
  startIndex = 0,
  className,
}: {
  data: DashboardData;
  incomeDelta: number;
  expenseDelta: number;
  startIndex?: number;
  className?: string;
}) {
  const { summary, series, creditObligations } = data;

  const running = React.useMemo(() => {
    let sum = 0;
    return series.map((point) => (sum += point.net));
  }, [series]);

  const cards = creditObligations.filter((c) => c.type === "CREDIT" && c.creditLimit && Number(c.creditLimit) > 0);
  const limit = cards.reduce((sum, c) => sum + Number(c.creditLimit), 0);
  const used = cards.reduce((sum, c) => sum + Math.max(0, Number(c.balance)), 0);
  const utilization = limit > 0 ? used / limit : null;
  const net = toNumber(summary.net);

  return (
    <div className={cn("grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4", className)}>
      <Tile
        index={startIndex}
        title="Income"
        icon={<ArrowDownLeft />}
        tint="positive"
        value={summary.income}
        footer={
          <>
            <DeltaPill value={incomeDelta} />
            <span className="truncate">
              <span className="@[12rem]:hidden">vs prev.</span>
              <span className="hidden @[12rem]:inline">vs last period</span>
            </span>
          </>
        }
        chart={<Sparkline data={series.map((s) => s.income)} color="hsl(var(--positive-fill))" />}
      />
      <Tile
        index={startIndex + 1}
        title="Expenses"
        icon={<ArrowUpRight />}
        tint="negative"
        value={summary.expense}
        footer={
          <>
            <DeltaPill value={expenseDelta} invert />
            <span className="truncate">
              <span className="@[12rem]:hidden">vs prev.</span>
              <span className="hidden @[12rem]:inline">vs last period</span>
            </span>
          </>
        }
        chart={<Sparkline data={series.map((s) => s.expense)} color="hsl(var(--negative-fill))" />}
      />
      <Tile
        index={startIndex + 2}
        title="Net saved"
        icon={<PiggyBank />}
        tint="brand"
        value={summary.net}
        signDisplay="exceptZero"
        valueClassName={net < 0 ? "text-negative" : undefined}
        footer={
          <span className="truncate">
            <span className="font-semibold text-foreground">{formatPercent(summary.savingsRate)}</span> of income kept
          </span>
        }
        chart={<Sparkline data={running} color="hsl(var(--brand))" />}
      />
      <Tile
        index={startIndex + 3}
        title="Liabilities"
        icon={<CreditCard />}
        tint="violet"
        value={summary.totalLiabilities}
        footer={<span className="truncate">Credit cards + loans</span>}
        chart={
          utilization !== null ? (
            <div className="pt-1">
              <div className="mb-1.5 flex justify-between text-[11px] text-muted-foreground">
                <span>Credit used</span>
                <span className="tabular font-medium text-foreground">{formatPercent(utilization, 0)}</span>
              </div>
              <Meter
                value={utilization}
                label="Credit utilization"
                color={
                  utilization >= 0.8
                    ? "hsl(var(--negative-fill))"
                    : utilization >= 0.5
                      ? "hsl(var(--caution-fill))"
                      : "hsl(var(--viz-2))"
                }
                delay={0.3}
              />
            </div>
          ) : (
            <div className="h-9" aria-hidden />
          )
        }
      />
    </div>
  );
}

function Tile({
  index,
  title,
  icon,
  tint,
  value,
  signDisplay,
  valueClassName,
  footer,
  chart,
}: {
  index: number;
  title: string;
  icon: React.ReactNode;
  tint: Tint;
  value: unknown;
  signDisplay?: "auto" | "exceptZero";
  valueClassName?: string;
  footer: React.ReactNode;
  chart: React.ReactNode;
}) {
  return (
    <WidgetCard
      index={index}
      label={title}
      className="p-4 transition-shadow duration-300 hover:shadow-float md:p-5"
      whileHover={{ y: -2 }}
    >
      <div className="flex items-center gap-2">
        <IconChip icon={icon} tint={tint} size="sm" />
        <span className="truncate text-[13px] font-medium text-muted-foreground">{title}</span>
      </div>
      <Amount
        value={value}
        signDisplay={signDisplay}
        delay={0.15 + index * 0.06}
        className={cn(
          "mt-3 text-[clamp(1.125rem,11cqw,1.75rem)] font-semibold leading-tight tracking-[-0.02em]",
          valueClassName,
        )}
      />
      <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">{footer}</div>
      <div className="mt-auto pt-3">{chart}</div>
    </WidgetCard>
  );
}
