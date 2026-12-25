"use client";

import * as React from "react";
import { format, subMonths } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import {
  Banknote,
  CalendarClock,
  CandlestickChart,
  ChartPie,
  Coins,
  Gem,
  Landmark,
  Layers,
  LineChart,
  MoreHorizontal,
  Scale,
  Shield,
  Sprout,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Amount, Masked, PrivacyToggle, useMaskedCompact, useMoney, usePrivacy } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { useElementSize } from "@/components/kit/hooks";
import { Segmented } from "@/components/kit/segmented";
import { ValueBand, type BandPoint } from "@/components/charts/value-band";
import { Sunburst, type SunburstGroup } from "@/components/charts/sunburst";
import { DivergingBars } from "@/components/charts/diverging-bars";
import { StackedColumns } from "@/components/charts/stacked-columns";
import { Meter } from "@/components/charts/meter";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getAssetClassLabel } from "@/lib/finance/asset-classes";
import { eachFinanceMonth, financeMonthKey } from "@/lib/finance/dates";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ── Types (same shape the portfolio API returns) ───────────────────────── */

export interface HoldingItem {
  id: string;
  type: "STOCK" | "MUTUAL_FUND" | "BOND" | "FIXED_DEPOSIT" | "PROVIDENT_FUND" | "COMMODITY";
  assetClass: string;
  symbol: string;
  name: string;
  units: number;
  avgBuyPrice: number;
  currentPrice: number;
  invested: number;
  currentValue: number;
  pnl: number;
  pnlPercent: number;
  incomeEarned?: number;
  lastPriceUpdate: string | null;
  accountId: string;
  accountName: string;
  interestRate: number | null;
  interestFreq: string | null;
  maturityDate: string | null;
  bondPayoutDay?: number | null;
  bondTdsRate?: number | null;
  recurringAmount?: number | null;
  purchaseDate: string;
  fixedIncomeLots?: { amount: number; occurredAt: string }[];
  tags: string[];
}

export interface PortfolioData {
  totalInvested: number;
  totalCurrentValue: number;
  totalPnl: number;
  totalPnlPercent: number;
  holdings: HoldingItem[];
  history: Array<{ date: string; dateKey?: string; invested: number; currentValue: number }>;
}

export interface HoldingActions {
  onSell: (h: HoldingItem) => void;
  onAdd: (h: HoldingItem) => void;
  onEdit: (h: HoldingItem) => void;
  onSip: (h: HoldingItem) => void;
}

export interface CashAccount {
  id: string;
  name: string;
  balance: number;
}

/* ── Shared helpers ─────────────────────────────────────────────────────── */

/** Asset-class colours, in step with the type colours on Home. */
const CLASS_STYLE: Record<string, { color: string; Icon: LucideIcon }> = {
  STOCKS_INDIA: { color: "hsl(var(--viz-1))", Icon: CandlestickChart },
  STOCKS_US: { color: "hsl(var(--viz-7))", Icon: CandlestickChart },
  ETF: { color: "hsl(var(--viz-6))", Icon: Layers },
  MUTUAL_FUND: { color: "hsl(var(--viz-5))", Icon: LineChart },
  GOLD: { color: "hsl(45 93% 47%)", Icon: Gem },
  SILVER: { color: "hsl(210 10% 62%)", Icon: Coins },
  BOND: { color: "hsl(var(--viz-4))", Icon: Banknote },
  FIXED_DEPOSIT: { color: "hsl(var(--viz-2))", Icon: Landmark },
  RECURRING_DEPOSIT: { color: "hsl(var(--viz-2) / 0.6)", Icon: CalendarClock },
  PROVIDENT_FUND: { color: "hsl(var(--viz-3))", Icon: Shield },
};
const CASH_STYLE = { color: "hsl(var(--viz-8))", Icon: Wallet };

export function classColor(cls: string) {
  return CLASS_STYLE[cls]?.color ?? "hsl(var(--muted-foreground))";
}

/** Fixed deposits, bonds and provident fund: tracked by rate, not by price. */
export function isFixedIncome(h: HoldingItem) {
  return h.type === "FIXED_DEPOSIT" || h.type === "BOND" || h.type === "PROVIDENT_FUND";
}

/** What a fixed-income holding has earned: bond interest, or growth for the rest. */
function growthOf(h: HoldingItem) {
  return h.type === "BOND" && h.incomeEarned !== undefined ? h.incomeEarned : h.pnl;
}

function signed(text: string, value: number) {
  return value > 0 ? `+${text}` : value < 0 ? `−${text.replace(/^-/, "")}` : text;
}

function pct(value: number) {
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}%`;
}

const DAY_MS = 86_400_000;
const monthShort = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "Asia/Kolkata" });

function ClassChip({ cls, size = "md" }: { cls: string; size?: "sm" | "md" }) {
  const style = CLASS_STYLE[cls] ?? { color: "hsl(var(--muted-foreground))", Icon: TrendingUp };
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full",
        size === "md" ? "h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]" : "h-8 w-8 [&_svg]:h-4 [&_svg]:w-4",
      )}
      style={{ color: style.color }}
    >
      <span className="absolute inset-0 rounded-full opacity-[0.14]" style={{ background: style.color }} />
      <style.Icon className="relative" />
    </span>
  );
}

function ReturnPill({ value }: { value: number }) {
  return (
    <span
      className={cn(
        "tabular shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        value >= 0 ? "bg-positive-fill/15 text-positive" : "bg-negative-fill/15 text-negative",
      )}
    >
      {pct(value)}
    </span>
  );
}

/* ── Portfolio history (daily, gaps carried forward) ────────────────────── */

export function fillPortfolioHistoryGaps(data: PortfolioData["history"]) {
  if (data.length === 0) return [];

  const points = [...data]
    .map((point) => ({ ...point, dateKey: point.dateKey ?? point.date }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const byDay = new Map(points.map((point) => [point.dateKey, point]));
  const start = new Date(`${points[0].dateKey}T00:00:00.000Z`);
  const today = indiaCalendarDay();
  const result: Array<PortfolioData["history"][number]> = [];
  let latest = points[0];

  for (let cursor = start; cursor <= today; cursor = new Date(cursor.getTime() + DAY_MS)) {
    const dateKey = cursor.toISOString().slice(0, 10);
    latest = byDay.get(dateKey) ?? latest;
    result.push({
      ...latest,
      dateKey,
      date: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    });
  }

  return result;
}

function indiaCalendarDay() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "0";
  return new Date(Date.UTC(Number(value("year")), Number(value("month")) - 1, Number(value("day"))));
}

/* ── Portfolio value: worth against cost over time ─────────────────────── */

const RANGES = [
  { value: "1M", days: 30 },
  { value: "3M", days: 90 },
  { value: "6M", days: 180 },
  { value: "1Y", days: 365 },
] as const;
type RangeValue = (typeof RANGES)[number]["value"] | "ALL";

export function PortfolioCard({ data, className }: { data: PortfolioData; className?: string }) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const filled = React.useMemo(() => fillPortfolioHistoryGaps(data.history ?? []), [data.history]);
  const ranges = RANGES.filter((r) => filled.length > r.days + 1);
  const [range, setRange] = React.useState<RangeValue>("ALL");
  const [active, setActive] = React.useState<number | null>(null);
  const [chartBox, chartSize] = useElementSize<HTMLDivElement>();

  const days = RANGES.find((r) => r.value === range)?.days;
  const visible = days ? filled.slice(-(days + 1)) : filled;
  // Over a year the same day appears twice, so the year is needed to tell them apart.
  const spansYears = visible[0]?.dateKey?.slice(0, 4) !== visible[visible.length - 1]?.dateKey?.slice(0, 4);
  const points: BandPoint[] = visible.map((p) => ({
    key: p.dateKey ?? p.date,
    label: spansYears && p.dateKey ? `${p.date}, ${p.dateKey.slice(0, 4)}` : p.date,
    value: p.currentValue,
    base: p.invested,
  }));
  const first = points[0];
  const last = points[points.length - 1];
  const gainMove = first && last ? last.value - last.base - (first.value - first.base) : 0;
  const added = first && last ? last.base - first.base : 0;
  const hasHistory = (data.history ?? []).length > 1;
  const positive = data.totalPnl >= 0;
  const point = active != null ? points[active] : null;

  return (
    <WidgetCard index={0} label="Portfolio value" className={className}>
      <WidgetHeader
        icon={<TrendingUp />}
        tint="brand"
        title="Portfolio value"
        subtitle={hasHistory ? "Worth against what you put in" : "Daily snapshots start today"}
        action={<PrivacyToggle />}
      />

      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 @xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="col-span-2 min-w-0 @xl:col-span-1">
          <p className="text-xs text-muted-foreground">Current value</p>
          <Amount
            value={data.totalCurrentValue}
            delay={0.2}
            className="mt-0.5 text-[clamp(1.875rem,6.5cqw,2.5rem)] font-semibold leading-tight tracking-[-0.035em]"
          />
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <ReturnPill value={data.totalPnlPercent} />
            <span>
              <Masked className={cn("tabular font-medium", positive ? "text-positive" : "text-negative")}>
                {signed(money.format(Math.abs(data.totalPnl)), data.totalPnl)}
              </Masked>{" "}
              all time · {data.holdings.length} holding{data.holdings.length === 1 ? "" : "s"}
            </span>
          </p>
        </div>
        <div className="min-w-0 @xl:border-l @xl:border-border @xl:pl-4">
          <p className="text-[11px] text-muted-foreground">Invested</p>
          <Amount
            value={data.totalInvested}
            delay={0.3}
            className="text-lg font-semibold leading-tight tracking-[-0.02em]"
          />
          <p className="mt-0.5 text-[11px] text-muted-foreground">Cost of current holdings</p>
        </div>
        <div className="min-w-0 border-l border-border pl-4">
          <p className="text-[11px] text-muted-foreground">{positive ? "Profit" : "Loss"}</p>
          <Amount
            value={Math.abs(data.totalPnl)}
            delay={0.35}
            className={cn(
              "text-lg font-semibold leading-tight tracking-[-0.02em]",
              positive ? "text-positive" : "text-negative",
            )}
          />
          <p className="mt-0.5 text-[11px] text-muted-foreground">{pct(data.totalPnlPercent)} on cost</p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex min-h-[18px] min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
          aria-hidden
        >
          {point ? (
            <>
              <span className="font-medium text-foreground">{point.label}</span>
              <span>
                Value <Masked className="tabular font-medium text-foreground">{money.compact(point.value)}</Masked>
              </span>
              <span>
                Invested <Masked className="tabular">{money.compact(point.base)}</Masked>
              </span>
              <span className={cn("font-medium", point.value >= point.base ? "text-positive" : "text-negative")}>
                <Masked className="tabular">
                  {signed(money.compact(Math.abs(point.value - point.base)), point.value - point.base)}
                </Masked>{" "}
                {point.value >= point.base ? "gain" : "loss"}
              </span>
            </>
          ) : hasHistory && first ? (
            <>
              <span>Since {first.label}</span>
              <span className={cn("font-medium", gainMove >= 0 ? "text-positive" : "text-negative")}>
                <Masked className="tabular">{signed(money.compact(Math.abs(gainMove)), gainMove)}</Masked> market move
              </span>
              <span>
                <Masked className="tabular">{money.compact(Math.max(0, added))}</Masked> added
              </span>
            </>
          ) : (
            <span>{points.length < 2 ? null : "The chart fills in as each day is recorded."}</span>
          )}
        </div>
        {ranges.length > 0 ? (
          <Segmented
            size="sm"
            label="Chart range"
            value={range}
            onChange={(v) => {
              setRange(v);
              setActive(null);
            }}
            options={[
              ...ranges.map((r) => ({ value: r.value as RangeValue, label: r.value })),
              { value: "ALL" as RangeValue, label: "All" },
            ]}
          />
        ) : null}
      </div>

      {/* Grows to fill the card when it sits beside a taller one. */}
      <div ref={chartBox} className="relative mt-3 min-h-[242px] flex-1">
        <div className="absolute inset-0">
          {points.length < 2 ? (
            <EmptyState
              bare
              size="compact"
              art="chart"
              icon={<TrendingUp />}
              title="Day one is in"
              description="Each day adds a point, so the line starts from the second one."
              className="h-full"
            />
          ) : (
            <ValueBand
              points={points}
              height={Math.max(220, chartSize.height - 22)}
              activeIndex={active}
              onActiveChange={setActive}
              formatAxis={compact}
              delay={0.25}
              label="Portfolio value against amount invested"
              describe={(p) =>
                `${p.label}: value ${money.compact(p.value)}, invested ${money.compact(p.base)}, ${
                  p.value >= p.base ? "gain" : "loss"
                } ${money.compact(Math.abs(p.value - p.base))}`
              }
            />
          )}
        </div>
      </div>

      <div
        className={cn(
          "mt-auto flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-4 text-[11px] text-muted-foreground",
          points.length < 2 && "hidden",
        )}
        aria-hidden
      >
        <Swatch line color="hsl(var(--brand))" label="Value" />
        <Swatch line dashed color="hsl(var(--muted-foreground))" label="Invested" />
        <Swatch color="hsl(var(--positive-fill) / 0.35)" label="Gain" />
        <Swatch color="hsl(var(--negative-fill) / 0.35)" label="Loss" />
      </div>
    </WidgetCard>
  );
}

function Swatch({ color, label, line, dashed }: { color: string; label: string; line?: boolean; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {line ? (
        <svg width="16" height="6" className="shrink-0">
          <line
            x1="1"
            x2="15"
            y1="3"
            y2="3"
            stroke={color}
            strokeWidth={dashed ? 1.5 : 2.5}
            strokeDasharray={dashed ? "4 3" : undefined}
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
      )}
      {label}
    </span>
  );
}

/* ── Allocation: classes inside, holdings outside ──────────────────────── */

export function AllocationCard({
  holdings,
  cash,
  className,
}: {
  holdings: HoldingItem[];
  cash: CashAccount[];
  className?: string;
}) {
  const money = useMoney();
  const cashTotal = cash.reduce((s, a) => s + Math.max(0, a.balance), 0);
  const [mode, setMode] = React.useState<"portfolio" | "wealth">("portfolio");
  const [active, setActive] = React.useState<string | null>(null);
  const withCash = mode === "wealth" && cashTotal > 0;

  const groups = React.useMemo<SunburstGroup[]>(() => {
    const byClass = new Map<string, HoldingItem[]>();
    for (const h of holdings) {
      if (h.currentValue <= 0) continue;
      byClass.set(h.assetClass, [...(byClass.get(h.assetClass) ?? []), h]);
    }
    const list: SunburstGroup[] = [...byClass.entries()].map(([cls, items]) => ({
      key: cls,
      label: getAssetClassLabel(cls),
      color: classColor(cls),
      value: items.reduce((s, h) => s + h.currentValue, 0),
      children: [...items]
        .sort((a, b) => b.currentValue - a.currentValue)
        .map((h) => ({ key: h.id, label: h.name, value: h.currentValue })),
    }));
    if (withCash) {
      list.push({
        key: "__cash__",
        label: "Bank & cash",
        color: CASH_STYLE.color,
        value: cashTotal,
        children: cash
          .filter((a) => a.balance > 0)
          .sort((a, b) => b.balance - a.balance)
          .map((a) => ({ key: `cash:${a.id}`, label: a.name, value: a.balance })),
      });
    }
    return list.sort((a, b) => b.value - a.value);
  }, [holdings, cash, cashTotal, withCash]);

  const total = groups.reduce((s, g) => s + g.value, 0);
  const find = (key: string | null) => {
    if (!key) return null;
    for (const g of groups) {
      if (g.key === key) return { label: g.label, value: g.value, sub: `${g.children.length} in this group` };
      const ch = g.children.find((c) => c.key === key);
      if (ch) return { label: ch.label, value: ch.value, sub: g.label };
    }
    return null;
  };
  const focus = find(active);
  const ranked = [...holdings].sort((a, b) => b.currentValue - a.currentValue);
  const portfolioTotal = holdings.reduce((s, h) => s + Math.max(0, h.currentValue), 0);
  const top3 = ranked.slice(0, 3).reduce((s, h) => s + h.currentValue, 0);

  return (
    <WidgetCard index={1} label="Allocation" className={className}>
      <WidgetHeader
        icon={<ChartPie />}
        tint="violet"
        title="Allocation"
        subtitle={withCash ? "Investments with bank & cash" : "By asset class, then holding"}
      />
      {cashTotal > 0 ? (
        <Segmented
          size="sm"
          className="mt-4 self-start"
          label="Allocation view"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setActive(null);
          }}
          options={[
            { value: "portfolio", label: "Investments" },
            { value: "wealth", label: "With cash" },
          ]}
        />
      ) : null}

      <div className="mt-5 flex justify-center">
        <Sunburst
          key={mode}
          groups={groups}
          size={224}
          activeKey={active}
          onActiveChange={setActive}
          delay={0.2}
          label={withCash ? "Total wealth by asset class and holding" : "Investments by asset class and holding"}
          describe={(key) => {
            const f = find(key);
            return f ? `${f.label}: ${total > 0 ? formatPercent(f.value / total, 1) : "0%"}` : "";
          }}
          center={
            focus ? (
              <div className="min-w-0">
                <p className="line-clamp-2 text-[11px] font-medium leading-tight text-muted-foreground">
                  {focus.label}
                </p>
                <Masked className="tabular mt-0.5 block text-base font-semibold leading-tight">
                  {money.compact(focus.value)}
                </Masked>
                <p className="tabular text-[11px] text-muted-foreground">
                  {total > 0 ? formatPercent(focus.value / total, 1) : "0%"}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-[11px] text-muted-foreground">{withCash ? "Total wealth" : "Current value"}</p>
                <Masked className="tabular mt-0.5 block text-base font-semibold leading-tight">
                  {money.compact(total)}
                </Masked>
                <p className="text-[11px] text-muted-foreground">{groups.length} group{groups.length === 1 ? "" : "s"}</p>
              </div>
            )
          }
        />
      </div>

      <ul className="mt-5 space-y-0.5" onPointerLeave={() => setActive(null)}>
        {groups.map((g) => (
          <li
            key={g.key}
            onPointerEnter={() => setActive(g.key)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm transition-[background-color,opacity]",
              active === g.key && "bg-muted",
              active && find(active) && active !== g.key && !g.children.some((c) => c.key === active) && "opacity-50",
            )}
          >
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} />
            <span className="min-w-0 flex-1 truncate">{g.label}</span>
            <span className="tabular shrink-0 text-[11px] text-muted-foreground">
              {total > 0 ? formatPercent(g.value / total, 1) : "0%"}
            </span>
            <Masked className="tabular w-20 shrink-0 text-right text-sm font-semibold">{money.compact(g.value)}</Masked>
          </li>
        ))}
      </ul>

      {ranked.length > 0 && portfolioTotal > 0 ? (
        <p className="mt-auto pt-4 text-[11px] text-muted-foreground">
          Largest: <span className="font-medium text-foreground">{ranked[0].name}</span> ·{" "}
          {formatPercent(ranked[0].currentValue / portfolioTotal, 1)} of investments
          {ranked.length > 3 ? <> · top 3 hold {formatPercent(top3 / portfolioTotal, 0)}</> : null}
        </p>
      ) : null}
    </WidgetCard>
  );
}

/* ── Performance: who is up and who is down ────────────────────────────── */

/** Deposits and bonds shown before "Show all". */
const FIXED_ROWS = 5;

export function PerformanceCard({ holdings, className }: { holdings: HoldingItem[]; className?: string }) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const [metric, setMetric] = React.useState<"percent" | "amount">("percent");
  const metricOf = (h: HoldingItem) => (metric === "percent" ? h.pnlPercent : h.pnl);
  const sorted = [...holdings].sort((a, b) => metricOf(b) - metricOf(a));
  // Few deposits make a short neighbour, so this list shortens with it.
  const deposits = Math.min(FIXED_ROWS, holdings.filter(isFixedIncome).length);
  const limit = deposits === 0 || deposits >= 4 ? 5 : deposits >= 2 ? 4 : 3;
  const split = sorted.length > limit * 2;
  const shown = split ? [...sorted.slice(0, limit), ...sorted.slice(-limit)] : sorted;
  const domain = {
    gain: Math.max(0, ...shown.map(metricOf)),
    loss: Math.max(0, ...shown.map((h) => -metricOf(h))),
  };
  const gaining = holdings.filter((h) => h.pnl > 0).length;
  const losing = holdings.filter((h) => h.pnl < 0).length;

  const toItem = (h: HoldingItem) => ({
    key: h.id,
    label: h.name,
    sublabel: getAssetClassLabel(h.assetClass),
    value: metricOf(h),
    display: metric === "percent" ? pct(h.pnlPercent) : hidden ? "••••" : signed(money.compact(Math.abs(h.pnl)), h.pnl),
  });

  const measure = (
    <Segmented
      size="sm"
      label="Measure"
      value={metric}
      onChange={setMetric}
      options={[
        { value: "percent", label: "Return" },
        { value: "amount", label: "Profit" },
      ]}
    />
  );

  return (
    <WidgetCard index={2} label="Performance" className={className}>
      {/* The switch sits in the header on wide cards and under it on narrow ones. */}
      <WidgetHeader
        icon={<Scale />}
        tint="teal"
        title="Performance"
        subtitle={`${gaining} gaining · ${losing} losing`}
        action={<div className="hidden @md:block">{measure}</div>}
      />
      <div className="mt-4 @md:hidden">{measure}</div>
      {/* Rows share any spare height, so the card always ends level with its neighbour. */}
      <div className="mt-4 flex flex-1 flex-col">
        {split ? (
          <>
            <DivergingBars
              className="flex flex-1 flex-col justify-between"
              items={sorted.slice(0, limit).map(toItem)}
              delay={0.2}
              domain={domain}
              label="Best performing holdings"
            />
            <div className="my-1.5 flex items-center gap-2 px-2 text-[11px] text-muted-foreground" aria-hidden>
              <span className="h-px flex-1 border-t border-dashed border-border" />
              {sorted.length - limit * 2} more in between
              <span className="h-px flex-1 border-t border-dashed border-border" />
            </div>
            <DivergingBars
              className="flex flex-1 flex-col justify-between"
              items={sorted.slice(-limit).map(toItem)}
              delay={0.35}
              domain={domain}
              label="Weakest holdings"
            />
          </>
        ) : (
          <DivergingBars items={shown.map(toItem)} delay={0.2} label="Holdings by return" />
        )}
      </div>
    </WidgetCard>
  );
}

/* ── Fixed income: rates, earnings and maturities ──────────────────────── */

export function FixedIncomeCard({ holdings, className }: { holdings: HoldingItem[]; className?: string }) {
  const money = useMoney();
  const fixed = holdings.filter(isFixedIncome);
  const value = fixed.reduce((s, h) => s + h.currentValue, 0);
  const rated = fixed.filter((h) => h.interestRate);
  const ratedBase = rated.reduce((s, h) => s + Math.max(0, h.invested), 0);
  const avgRate =
    ratedBase > 0 ? rated.reduce((s, h) => s + (h.interestRate ?? 0) * Math.max(0, h.invested), 0) / ratedBase : null;
  const earned = fixed.reduce((s, h) => s + Math.max(0, growthOf(h)), 0);
  const now = Date.now();
  const rows = [...fixed].sort((a, b) => {
    const am = a.maturityDate ? new Date(a.maturityDate).getTime() : Infinity;
    const bm = b.maturityDate ? new Date(b.maturityDate).getTime() : Infinity;
    return am - bm;
  });
  const next = rows.find((h) => h.maturityDate && new Date(h.maturityDate).getTime() >= now);
  const [all, setAll] = React.useState(false);
  const visible = all ? rows : rows.slice(0, FIXED_ROWS);

  return (
    <WidgetCard index={3} label="Fixed income" className={className}>
      <WidgetHeader
        icon={<Landmark />}
        tint="amber"
        title="Fixed income"
        subtitle={
          next?.maturityDate
            ? `Next maturity ${format(new Date(next.maturityDate), "MMM d, yyyy")}`
            : "Deposits, bonds and provident fund"
        }
      />
      <dl className="mt-5 grid grid-cols-3 gap-3">
        <div className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">Held</dt>
          <dd>
            <Amount value={value} delay={0.25} className="text-lg font-semibold leading-tight tracking-[-0.02em]" />
          </dd>
        </div>
        <div className="min-w-0 border-l border-border pl-3">
          <dt className="text-[11px] text-muted-foreground">Avg rate</dt>
          <dd className="tabular text-lg font-semibold leading-tight">
            {avgRate != null ? `${avgRate.toFixed(2)}%` : "—"}
          </dd>
        </div>
        <div className="min-w-0 border-l border-border pl-3">
          <dt className="text-[11px] text-muted-foreground">Earned</dt>
          <dd>
            <Amount
              value={earned}
              delay={0.3}
              className="text-lg font-semibold leading-tight tracking-[-0.02em] text-positive"
            />
          </dd>
        </div>
      </dl>

      <ul className="mt-5 space-y-3">
        {visible.map((h, i) => {
          const start = new Date(h.purchaseDate).getTime();
          const end = h.maturityDate ? new Date(h.maturityDate).getTime() : null;
          const matured = end != null && end < now;
          const progress = end != null && end > start ? (now - start) / (end - start) : null;
          const daysLeft = end != null ? Math.ceil((end - now) / DAY_MS) : null;
          return (
            <li key={h.id} className="rounded-2xl bg-muted/50 px-3 py-2.5">
              <div className="flex items-center gap-3">
                <ClassChip cls={h.assetClass} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{h.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {getAssetClassLabel(h.assetClass)}
                    {h.interestRate ? ` · ${h.interestRate}%` : ""}
                    {h.interestFreq ? ` · ${h.interestFreq.toLowerCase().replace(/_/g, " ")}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <Masked className="tabular block text-[13px] font-semibold">{money.compact(h.currentValue)}</Masked>
                  <p className={cn("text-[11px]", matured ? "font-medium text-caution" : "text-muted-foreground")}>
                    {end == null
                      ? "No fixed maturity"
                      : matured
                        ? "Matured"
                        : daysLeft! <= 60
                          ? `${daysLeft} days left`
                          : format(new Date(end), "MMM yyyy")}
                  </p>
                </div>
              </div>
              {progress != null ? (
                <Meter
                  className="mt-2.5 bg-background"
                  height={4}
                  value={progress}
                  color={classColor(h.assetClass)}
                  delay={0.3 + i * 0.05}
                  label={`${h.name}: ${formatPercent(Math.min(1, Math.max(0, progress)), 0)} of the term done`}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {rows.length > FIXED_ROWS ? (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3 w-full rounded-full text-xs text-muted-foreground"
          aria-expanded={all}
          onClick={() => setAll((v) => !v)}
        >
          {all ? "Show less" : `Show all ${rows.length}`}
        </Button>
      ) : null}
    </WidgetCard>
  );
}

/* ── Contributions: money put in each month ────────────────────────────── */

export function ContributionsCard({
  holdings,
  chartHeight = 160,
  className,
}: {
  holdings: HoldingItem[];
  /** Taller when the card sits beside a tall one. */
  chartHeight?: number | string;
  className?: string;
}) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const [active, setActive] = React.useState<string | null>(null);

  const { columns, total, months } = React.useMemo(() => {
    const monthDates = eachFinanceMonth(subMonths(new Date(), 11), new Date());
    const buckets = new Map(monthDates.map((d) => [financeMonthKey(d), new Map<string, number>()]));
    for (const h of holdings) {
      for (const lot of h.fixedIncomeLots ?? []) {
        const bucket = buckets.get(financeMonthKey(new Date(lot.occurredAt)));
        if (!bucket || !(lot.amount > 0)) continue;
        bucket.set(h.assetClass, (bucket.get(h.assetClass) ?? 0) + lot.amount);
      }
    }
    let sum = 0;
    const cols = monthDates.map((d) => {
      const key = financeMonthKey(d);
      const bucket = buckets.get(key)!;
      const parts = [...bucket.entries()].sort((a, b) => b[1] - a[1]);
      const colTotal = parts.reduce((s, [, v]) => s + v, 0);
      sum += colTotal;
      return {
        key,
        label: monthShort.format(new Date(d.getTime() + 15 * DAY_MS)),
        long: format(new Date(d.getTime() + 15 * DAY_MS), "MMMM yyyy"),
        total: colTotal,
        parts,
      };
    });
    return { columns: cols, total: sum, months: cols.length };
  }, [holdings]);

  const average = months > 0 ? total / months : 0;
  const sips = holdings.filter((h) => h.recurringAmount && h.recurringAmount > 0);
  const sipMonthly = sips.reduce((s, h) => s + (h.recurringAmount ?? 0), 0);
  const focus = columns.find((c) => c.key === active) ?? null;
  const classesUsed = [...new Set(columns.flatMap((c) => c.parts.map(([cls]) => cls)))];

  return (
    <WidgetCard index={4} label="Contributions" className={className}>
      <WidgetHeader
        icon={<Sprout />}
        tint="positive"
        title="Contributions"
        subtitle="Money put into your current holdings, last 12 months"
      />
      <dl className="mt-5 grid grid-cols-3 gap-3">
        <div className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">Added</dt>
          <dd>
            <Amount value={total} delay={0.25} className="text-lg font-semibold leading-tight tracking-[-0.02em]" />
          </dd>
        </div>
        <div className="min-w-0 border-l border-border pl-3">
          <dt className="text-[11px] text-muted-foreground">Monthly average</dt>
          <dd>
            <Amount value={average} delay={0.3} className="text-lg font-semibold leading-tight tracking-[-0.02em]" />
          </dd>
        </div>
        <div className="min-w-0 border-l border-border pl-3">
          <dt className="text-[11px] text-muted-foreground">Recurring</dt>
          <dd>
            <Amount
              value={sipMonthly}
              delay={0.35}
              className="text-lg font-semibold leading-tight tracking-[-0.02em]"
            />
          </dd>
          <p className="text-[11px] text-muted-foreground">
            {sips.length} plan{sips.length === 1 ? "" : "s"}
          </p>
        </div>
      </dl>

      <div
        className="mt-4 flex min-h-[18px] flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground"
        aria-hidden
      >
        {focus ? (
          <>
            <span className="font-medium text-foreground">{focus.long}</span>
            <span>
              <Masked className="tabular font-medium text-foreground">{money.compact(focus.total)}</Masked> added
            </span>
            {focus.parts[0] ? (
              <span>
                Mostly {getAssetClassLabel(focus.parts[0][0])} ·{" "}
                <Masked className="tabular">{money.compact(focus.parts[0][1])}</Masked>
              </span>
            ) : null}
          </>
        ) : total > 0 ? (
          <span>Point at a month to see what went in</span>
        ) : (
          <span>No purchases in the last 12 months</span>
        )}
      </div>

      <div className="mt-3">
        <StackedColumns
          height={chartHeight}
          average={average}
          averageLabel={hidden ? "Avg" : `Avg ${money.compact(average)}`}
          activeKey={active}
          onActiveChange={setActive}
          delay={0.25}
          label="Money put in each month by asset class"
          columns={columns.map((c) => ({
            key: c.key,
            label: c.label,
            segments: c.parts.map(([cls, v]) => ({ key: cls, value: v, color: classColor(cls) })),
            description: `${c.long}: ${hidden ? "amount hidden" : money.compact(c.total)} added`,
          }))}
        />
      </div>

      {classesUsed.length > 0 ? (
        <div className="mt-auto flex flex-wrap gap-x-3 gap-y-1.5 pt-4 text-[11px] text-muted-foreground" aria-hidden>
          {classesUsed.map((cls) => (
            <span key={cls} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: classColor(cls) }} />
              {getAssetClassLabel(cls)}
            </span>
          ))}
        </div>
      ) : null}
    </WidgetCard>
  );
}

/* ── Holdings ──────────────────────────────────────────────────────────── */

export type HoldingFilter = "all" | "stocks" | "mf" | "bonds" | "fd" | "rd" | "pf";

export const HOLDING_FILTERS: Array<{ value: HoldingFilter; label: string; test: (h: HoldingItem) => boolean }> = [
  { value: "all", label: "All", test: () => true },
  { value: "stocks", label: "Stocks", test: (h) => h.type === "STOCK" },
  { value: "mf", label: "MF", test: (h) => h.type === "MUTUAL_FUND" },
  { value: "bonds", label: "Bonds", test: (h) => h.assetClass === "BOND" },
  { value: "fd", label: "FDs", test: (h) => h.assetClass === "FIXED_DEPOSIT" },
  { value: "rd", label: "RDs", test: (h) => h.assetClass === "RECURRING_DEPOSIT" },
  { value: "pf", label: "PF", test: (h) => h.type === "PROVIDENT_FUND" },
];

/** Whole shares stay whole; part shares (common for US stocks) keep their decimals. */
function formatUnits(h: HoldingItem) {
  return h.type === "STOCK" ? String(Number(h.units.toFixed(4))) : h.units.toFixed(3);
}

/** Actions a holding offers, with the same rules and labels as before. */
function actionsFor(h: HoldingItem) {
  const fixed = isFixedIncome(h);
  return {
    canAdd: h.type === "STOCK" && h.units > 0,
    canSip: (h.type === "MUTUAL_FUND" || h.type === "PROVIDENT_FUND") && !h.recurringAmount,
    sipLabel: h.type === "PROVIDENT_FUND" ? "Contribution" : "SIP",
    sipMenuLabel: h.type === "PROVIDENT_FUND" ? "Set up contribution" : "Set up SIP",
    recurringBadge:
      (h.type === "MUTUAL_FUND" || h.type === "PROVIDENT_FUND") && h.recurringAmount
        ? { label: h.type === "PROVIDENT_FUND" ? "PF" : "SIP", amount: h.recurringAmount }
        : null,
    canSell: h.units > 0,
    sellLabel: fixed ? "Redeem" : "Sell",
  };
}

export function HoldingCard({
  holding: h,
  index,
  share,
  ...actions
}: { holding: HoldingItem; index: number; share: number } & HoldingActions) {
  const money = useMoney();
  const fixed = isFixedIncome(h);
  const growth = growthOf(h);
  const a = actionsFor(h);
  const delay = Math.min(index, 12) * 0.035;
  const ratio = h.invested > 0 ? h.currentValue / h.invested : 1;

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 280, damping: 30, delay }}
      className="surface flex list-none flex-col p-5 @container"
    >
      <div className="flex items-start gap-3">
        <ClassChip cls={h.assetClass} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{h.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[h.symbol, h.accountName].filter(Boolean).join(" · ")}
          </p>
        </div>
        <ReturnPill value={h.pnlPercent} />
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-muted-foreground">{getAssetClassLabel(h.assetClass)} · value</p>
          <Amount
            value={h.currentValue}
            delay={0.15 + delay}
            className="text-[clamp(1.375rem,9cqw,1.625rem)] font-semibold leading-tight tracking-[-0.03em]"
          />
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-muted-foreground">Invested</p>
          <Masked className="tabular block text-sm font-semibold">{money.compact(h.invested)}</Masked>
          <p className="tabular text-[11px] text-muted-foreground">{formatPercent(share, 1)} of portfolio</p>
        </div>
      </div>

      <CostValueBar
        className="mt-4"
        cost={h.invested}
        value={h.currentValue}
        color={classColor(h.assetClass)}
        delay={0.2 + delay}
        label={`${h.name}: worth ${formatPercent(ratio, 0)} of its cost`}
      />
      <p className="mt-2 text-[11px] text-muted-foreground">
        {fixed && h.type === "BOND" ? (
          <>
            <Masked className="tabular font-medium text-positive">{money.compact(Math.max(0, growth))}</Masked> interest
            earned
          </>
        ) : fixed ? (
          <>
            <Masked className="tabular font-medium text-positive">{money.compact(Math.max(0, growth))}</Masked> growth
          </>
        ) : (
          <>
            <Masked className={cn("tabular font-medium", h.pnl >= 0 ? "text-positive" : "text-negative")}>
              {signed(money.compact(Math.abs(h.pnl)), h.pnl)}
            </Masked>{" "}
            {h.pnl >= 0 ? "profit" : "loss"}
          </>
        )}
      </p>

      <dl className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-muted/50 px-3 py-2.5 text-[11px]">
        {fixed ? (
          <>
            <Fact label="Rate" value={h.interestRate ? `${h.interestRate}%` : "—"} />
            <Fact label="Matures" value={h.maturityDate ? format(new Date(h.maturityDate), "MMM yyyy") : "Open"} />
            <Fact label="Since" value={format(new Date(h.purchaseDate), "MMM yyyy")} />
          </>
        ) : (
          <>
            <Fact label="Units" value={formatUnits(h)} />
            <Fact label="Avg price" value={<Masked>{money.format(h.avgBuyPrice)}</Masked>} />
            <Fact label="Current" value={<Masked>{money.format(h.currentPrice)}</Masked>} />
          </>
        )}
      </dl>

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <span className="min-w-0 truncate text-[11px] text-muted-foreground">
            {a.recurringBadge ? (
              <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
                {a.recurringBadge.label} <Masked>{money.compact(a.recurringBadge.amount)}</Masked>
              </span>
            ) : h.lastPriceUpdate ? (
              `Updated ${format(new Date(h.lastPriceUpdate), "MMM d")}`
            ) : fixed ? (
              h.maturityDate ? (
                `Matures ${format(new Date(h.maturityDate), "MMM d, yyyy")}`
              ) : (
                ""
              )
            ) : (
              "Price not fetched"
            )}
          </span>
          <div className="flex shrink-0 gap-1">
            {a.canAdd ? <ChipButton onClick={() => actions.onAdd(h)}>Add</ChipButton> : null}
            {a.canSip ? <ChipButton onClick={() => actions.onSip(h)}>{a.sipLabel}</ChipButton> : null}
            <ChipButton onClick={() => actions.onEdit(h)}>Edit</ChipButton>
            {a.canSell ? <ChipButton onClick={() => actions.onSell(h)}>{a.sellLabel}</ChipButton> : null}
          </div>
        </div>
      </div>
    </motion.li>
  );
}

/**
 * Cost against worth on one bar: the colour runs to what the holding is worth,
 * a green run past the cost tick is the gain, a red run back to cost is the loss.
 */
function CostValueBar({
  cost,
  value,
  color,
  delay = 0,
  className,
  label,
}: {
  cost: number;
  value: number;
  color: string;
  delay?: number;
  className?: string;
  label: string;
}) {
  const reduce = useReducedMotion();
  const scale = Math.max(cost, value, 1);
  const held = (Math.max(0, Math.min(cost, value)) / scale) * 100;
  const diff = (Math.abs(value - cost) / scale) * 100;
  const gain = value >= cost;
  const spring = { type: "spring" as const, stiffness: 140, damping: 26, delay };
  return (
    <div
      className={cn("relative h-1.5 w-full", className)}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuenow={Math.round((value / (cost || 1)) * 100)}
    >
      <div className="absolute inset-0 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-l-full"
          style={{ backgroundColor: color }}
          initial={{ width: reduce ? `${held}%` : "0%" }}
          animate={{ width: `${held}%` }}
          transition={spring}
        />
        {diff > 0 ? (
          <motion.div
            className={cn("absolute inset-y-0 rounded-r-full", !gain && "stripes")}
            style={{
              left: `${held}%`,
              backgroundColor: gain ? "hsl(var(--positive-fill))" : "hsl(var(--negative-fill) / 0.55)",
            }}
            initial={{ width: reduce ? `${diff}%` : "0%" }}
            animate={{ width: `${diff}%` }}
            transition={{ ...spring, delay: delay + 0.3 }}
          />
        ) : null}
      </div>
      {/* Cost tick */}
      <span
        aria-hidden
        className="absolute -bottom-1 -top-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
        style={{ left: `${(cost / scale) * 100}%` }}
      />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular truncate font-semibold text-foreground">{value}</dd>
    </div>
  );
}

function ChipButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant="outline" size="sm" className="h-7 rounded-full px-2.5 text-[11px]" onClick={onClick}>
      {children}
    </Button>
  );
}

function HoldingMenu({ holding: h, ...actions }: { holding: HoldingItem } & HoldingActions) {
  const a = actionsFor(h);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full" aria-label={`Actions for ${h.name}`}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {a.canAdd ? <DropdownMenuItem onClick={() => actions.onAdd(h)}>Add quantities</DropdownMenuItem> : null}
        {a.canSip ? <DropdownMenuItem onClick={() => actions.onSip(h)}>{a.sipMenuLabel}</DropdownMenuItem> : null}
        <DropdownMenuItem onClick={() => actions.onEdit(h)}>Edit</DropdownMenuItem>
        {a.canSell ? <DropdownMenuItem onClick={() => actions.onSell(h)}>{a.sellLabel}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const TABLE_ASSET_LABELS: Record<string, string> = { FIXED_DEPOSIT: "FD", PROVIDENT_FUND: "PF" };

export function HoldingsTable({
  holdings,
  mode = "market",
  ...actions
}: { holdings: HoldingItem[]; mode?: "market" | "fixedIncome" } & HoldingActions) {
  const money = useMoney();
  const fixedTable = mode === "fixedIncome";
  const head = "px-3 py-2.5 text-[11px] font-medium text-muted-foreground";
  const cell = "tabular whitespace-nowrap px-3 py-3 text-right text-[13px]";

  return (
    <div className="surface overflow-hidden">
      {/* Wide screens: a full table */}
      <div className="relative hidden overflow-x-auto lg:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-right">
              <th className={cn(head, "pl-5 text-left")}>Name</th>
              <th className={cn(head, "text-left")}>Type</th>
              {fixedTable ? (
                <>
                  <th className={head}>Rate</th>
                  <th className={head}>Maturity</th>
                </>
              ) : (
                <>
                  <th className={head}>Units</th>
                  <th className={head}>Avg Price</th>
                  <th className={head}>Current</th>
                </>
              )}
              <th className={head}>Invested</th>
              <th className={head}>Value</th>
              <th className={head}>P&amp;L</th>
              <th className={head}>Return</th>
              <th className={cn(head, "w-12 pr-4")}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="hairline">
            {holdings.map((h) => {
              const positive = h.pnl >= 0;
              const fixed = isFixedIncome(h);
              return (
                <tr key={h.id} className="transition-colors hover:bg-muted/40">
                  <td className="py-3 pl-5 pr-3">
                    <div className="flex items-center gap-3">
                      <ClassChip cls={h.assetClass} size="sm" />
                      <div className="min-w-0">
                        <p className="max-w-[260px] truncate text-[13px] font-medium">{h.name}</p>
                        <p className="text-[11px] text-muted-foreground">{h.symbol}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {TABLE_ASSET_LABELS[h.assetClass] ?? getAssetClassLabel(h.assetClass)}
                    </span>
                  </td>
                  {fixedTable ? (
                    <>
                      <td className={cell}>{h.interestRate ? `${h.interestRate}%` : "—"}</td>
                      <td className={cell}>{h.maturityDate ? format(new Date(h.maturityDate), "MMM d, yyyy") : "—"}</td>
                    </>
                  ) : (
                    <>
                      <td className={cell}>{fixed ? "—" : formatUnits(h)}</td>
                      <td className={cell}>{fixed ? "—" : <Masked>{money.format(h.avgBuyPrice)}</Masked>}</td>
                      <td className={cell}>{fixed ? "—" : <Masked>{money.format(h.currentPrice)}</Masked>}</td>
                    </>
                  )}
                  <td className={cell}>
                    <Masked>{money.format(h.invested)}</Masked>
                  </td>
                  <td className={cn(cell, "font-semibold")}>
                    <Masked>{money.format(h.currentValue)}</Masked>
                  </td>
                  <td className={cn(cell, "font-medium", positive ? "text-positive" : "text-negative")}>
                    <Masked>{signed(money.format(Math.abs(h.pnl)), h.pnl)}</Masked>
                  </td>
                  <td className={cn(cell, positive ? "text-positive" : "text-negative")}>{pct(h.pnlPercent)}</td>
                  <td className="py-3 pl-1 pr-4 text-right">
                    <HoldingMenu holding={h} {...actions} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Narrow screens: compact rows */}
      <ul className="hairline lg:hidden">
        {holdings.map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-4 py-3">
            <ClassChip cls={h.assetClass} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{h.name}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {fixedTable
                  ? [
                      h.interestRate ? `${h.interestRate}%` : null,
                      h.maturityDate ? format(new Date(h.maturityDate), "MMM yyyy") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || getAssetClassLabel(h.assetClass)
                  : `${TABLE_ASSET_LABELS[h.assetClass] ?? getAssetClassLabel(h.assetClass)} · ${h.symbol}`}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <Masked className="tabular block text-[13px] font-semibold">{money.compact(h.currentValue)}</Masked>
              <p className={cn("tabular text-[11px] font-medium", h.pnl >= 0 ? "text-positive" : "text-negative")}>
                {pct(h.pnlPercent)}
              </p>
            </div>
            <HoldingMenu holding={h} {...actions} />
          </li>
        ))}
      </ul>
    </div>
  );
}
