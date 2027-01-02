"use client";

import * as React from "react";
import useSWR from "swr";
import { AnimatePresence, motion } from "motion/react";
import { Info, Landmark, PieChart, TrendingUp } from "lucide-react";
import { Amount, Masked, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Segmented } from "@/components/kit/segmented";
import { buildRangeQuery, customSpan, type RangeValue } from "@/components/dashboard/range-picker";
import { spanLabel } from "@/lib/day-span";
import { StackedArea, type AreaLayer, type StackedPoint } from "@/components/charts/stacked-area";
import { AreaScrub } from "@/components/charts/area-scrub";
import { Sparkline } from "@/components/charts/sparkline";
import { Treemap, type TreemapItem } from "@/components/charts/treemap";
import { EmptyState } from "@/components/ui/empty-state";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { classColor } from "@/components/investments/class-style";
import { getAssetClassLabel } from "@/lib/finance/asset-classes";
import { cn } from "@/lib/utils";
import { DeltaChip, Fact } from "./overview-cards";
import {
  changeOf,
  elapsedPoints,
  percent,
  signedPercent,
  type AccountHistory,
  type HistoryKind,
  type NetWorthPoint,
} from "./report-data";

const PERIODS: Array<{ value: HistoryKind; label: string }> = [
  { value: "WEEK", label: "W" },
  { value: "MONTH", label: "M" },
  { value: "YEAR", label: "Y" },
];
const PERIOD_NAME = { WEEK: "this week", MONTH: "this month", YEAR: "this year" } as const;

/**
 * The period a history card shows. It has its own W / M / Y choice and follows
 * the page when the range there changes; a custom range adds itself as a choice.
 */
function useHistoryPeriod(range: RangeValue, initial: HistoryKind) {
  const span = customSpan(range);
  const [period, setPeriod] = React.useState<HistoryKind>(span ? "CUSTOM" : initial);
  const query = buildRangeQuery(range);
  const seen = React.useRef(query);
  React.useEffect(() => {
    if (seen.current === query) return;
    seen.current = query;
    setPeriod(range.kind);
  }, [query, range.kind]);

  // The page may have left its custom range a moment before this catches up.
  const shown: HistoryKind = period === "CUSTOM" && !span ? initial : period;
  return {
    period: shown,
    setPeriod,
    options: span ? [...PERIODS, { value: "CUSTOM" as const, label: spanLabel(span, { short: true }) }] : PERIODS,
    name: shown === "CUSTOM" ? spanLabel(span!) : PERIOD_NAME[shown],
    query: shown === "CUSTOM" ? query : `kind=${shown}`,
  };
}

/* ── Net worth over time ─────────────────────────────────────────────────── */

const NET_WORTH_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "Net Worth (All)" },
  { value: "ASSETS", label: "Bank Accounts" },
  { value: "LIABILITIES", label: "Liabilities" },
  { value: "INVESTMENTS", label: "All Investments" },
  { value: "STOCKS", label: "Stocks only" },
  { value: "MF", label: "Mutual Funds" },
  { value: "BONDS", label: "Bonds" },
  { value: "FD", label: "Fixed Deposits" },
  { value: "PF", label: "Provident Fund" },
  { value: "GOLD", label: "Gold" },
];

const LAYERS: AreaLayer[] = [
  { key: "assets", label: "Accounts", color: "hsl(var(--viz-6))" },
  { key: "investments", label: "Investments", color: "hsl(var(--viz-2))" },
  { key: "liabilities", label: "Owed", color: "hsl(var(--negative-fill))", negative: true },
];

export function NetWorthCard({
  range,
  index = 0,
  className,
}: {
  range: RangeValue;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const { period, setPeriod, options, name, query } = useHistoryPeriod(range, "YEAR");
  const [filter, setFilter] = React.useState("ALL");
  const [active, setActive] = React.useState<number | null>(null);
  const { data } = useSWR<NetWorthPoint[]>(`/api/reports/networth-history?${query}&filter=${filter}`);

  // The endpoint fills the whole period, future included; stop at today.
  const points = React.useMemo(() => {
    if (!data) return null;
    const now = Date.now();
    const past = data.filter((p) => new Date(p.dateRaw).getTime() <= now);
    return past.length > 0 ? past : data.slice(0, 1);
  }, [data]);

  React.useEffect(() => setActive(null), [query, filter]);

  // Past investment values come from recorded snapshots where they exist; flag the rest.
  const estimated = React.useMemo(() => {
    const sources = (points ?? []).map((p) => p.investmentsSource).filter(Boolean);
    const guesses = sources.filter((s) => s === "estimate").length;
    if (guesses === 0) return null;
    return sources.some((s) => s === "snapshot") ? "some" : "all";
  }, [points]);

  const all = filter === "ALL";
  const filterLabel = NET_WORTH_FILTERS.find((f) => f.value === filter)?.label ?? filter;
  const valueOf = (p: NetWorthPoint) => (all ? p.netWorth : p.filtered);
  const first = points?.[0];
  const last = points?.[points.length - 1];
  const point = active != null && points ? points[active] : last;
  const change = first && last ? changeOf(valueOf(last), valueOf(first)) : null;
  // Owing less is the good direction when looking at debts alone.
  const better = change && change.delta !== 0 ? (filter === "LIABILITIES" ? change.delta < 0 : change.delta > 0) : null;

  const stacked: StackedPoint[] = React.useMemo(
    () =>
      (points ?? []).map((p) => ({
        key: p.dateRaw,
        label: p.date,
        total: p.netWorth,
        values: { assets: p.assets, investments: p.investments, liabilities: p.liabilities },
      })),
    [points],
  );

  return (
    <WidgetCard index={index} label="Net worth" className={className}>
      <WidgetHeader
        icon={<TrendingUp />}
        tint="brand"
        title="Net worth over time"
        subtitle={all ? "What you own, less what you owe" : filterLabel}
        action={
          <div className="hidden items-center gap-2 @2xl:flex">
            <FilterSelect value={filter} onChange={setFilter} />
            <Segmented options={options} value={period} onChange={setPeriod} label="Net worth period" size="sm" />
          </div>
        }
      />
      <div className="mt-4 flex flex-wrap items-center gap-2 @2xl:hidden">
        <FilterSelect value={filter} onChange={setFilter} />
        <Segmented options={options} value={period} onChange={setPeriod} label="Net worth period" size="sm" />
      </div>

      {!points ? (
        <div className="shimmer mt-5 h-[300px] rounded-2xl" />
      ) : points.length === 0 || !point || (points ?? []).every((p) => !p.assets && !p.investments && !p.liabilities) ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<TrendingUp />}
          title="Not enough data"
          description="Add accounts and transactions to see your net worth move."
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <div className="min-w-0">
              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={active != null ? point.date : "now"}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  className="text-xs text-muted-foreground"
                >
                  {active != null ? point.date : `Latest · ${point.date}`}
                </motion.p>
              </AnimatePresence>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Amount
                  value={valueOf(point)}
                  notation="standard"
                  delay={0.2}
                  className="text-[clamp(1.75rem,5cqw,2.25rem)] font-semibold leading-tight tracking-[-0.03em]"
                />
                {change && active == null ? <DeltaChip text={signedPercent(change.pct, 1)} better={better} /> : null}
              </div>
              {change && active == null ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  <Masked
                    className={cn(
                      "tabular font-medium",
                      better ? "text-positive" : better === false ? "text-negative" : "",
                    )}
                  >
                    {`${change.delta > 0 ? "+" : change.delta < 0 ? "−" : ""}${money.format(Math.abs(change.delta))}`}
                  </Masked>{" "}
                  since {first?.date}
                </p>
              ) : null}
            </div>
            {all ? (
              <dl className="grid grid-cols-3 gap-x-6 gap-y-2">
                {LAYERS.map((l) => (
                  <div key={l.key} className="min-w-0">
                    <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="h-2 w-2 rounded-[3px]" style={{ background: l.color }} aria-hidden />
                      {l.label}
                    </dt>
                    <dd className="tabular mt-0.5 text-sm font-semibold">
                      <Masked>{money.compact(point[l.key as "assets" | "investments" | "liabilities"])}</Masked>
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>

          <div className="mt-5">
            {all ? (
              <StackedArea
                points={stacked}
                layers={LAYERS}
                height={260}
                activeIndex={active}
                onActiveChange={setActive}
                formatAxis={compact}
                describe={(p) =>
                  `${p.label}: net worth ${money.format(p.total)}; accounts ${money.format(p.values.assets)}, investments ${money.format(p.values.investments)}, owed ${money.format(p.values.liabilities)}`
                }
                delay={0.3}
                label={`Net worth ${name}`}
              />
            ) : (
              <AreaScrub
                points={points.map((p) => ({ key: p.dateRaw, label: p.date, value: p.filtered }))}
                height={260}
                color={filter === "LIABILITIES" ? "hsl(var(--negative-fill))" : "hsl(var(--brand))"}
                activeIndex={active}
                onActiveChange={setActive}
                formatAxis={compact}
                describe={(p) => `${p.label}: ${money.format(p.value)}`}
                delay={0.3}
                label={`${filterLabel} ${name}`}
              />
            )}
          </div>
          {all ? (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" aria-hidden>
              <li className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded-full bg-foreground" />
                Net worth
              </li>
              {LAYERS.map((l) => (
                <li key={l.key} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-[3px] opacity-70" style={{ background: l.color }} />
                  {l.label}
                </li>
              ))}
            </ul>
          ) : null}
          {estimated ? (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-muted-foreground">
              <Info className="mt-px h-3 w-3 shrink-0" aria-hidden />
              <span>
                {estimated === "all"
                  ? "Past investment values are estimates: what you held then, at today's prices."
                  : "Some past investment values are estimates (what you held then, at today's prices). The rest use the portfolio value recorded that day."}
              </span>
            </p>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}

function FilterSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-8 w-[150px] rounded-full text-xs" aria-label="Show">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {NET_WORTH_FILTERS.map((f) => (
          <SelectItem key={f.value} value={f.value}>
            {f.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/* ── Cash balances, account by account ───────────────────────────────────── */

export function BalancesCard({
  range,
  index = 0,
  className,
}: {
  range: RangeValue;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { period, setPeriod, options, name, query } = useHistoryPeriod(range, range.kind);
  const { data } = useSWR<AccountHistory>(`/api/reports/account-history?${query}`);

  const view = React.useMemo(() => {
    if (!data || data.series.length === 0) return null;
    const series = data.series.slice(0, elapsedPoints(period, data.series.length));
    const totals = series.map((p) => Number(p.total) || 0);
    const rows = data.accounts
      .map((a) => {
        const values = series.map((p) => Number(p[a.name]) || 0);
        const start = values[0] ?? 0;
        const end = values[values.length - 1] ?? 0;
        return { id: a.id, name: a.name, values, start, end, delta: end - start };
      })
      .sort((a, b) => b.end - a.end);
    return { series, totals, rows };
  }, [data, period]);

  const totalNow = view ? view.totals[view.totals.length - 1] : 0;
  const totalStart = view ? view.totals[0] : 0;
  const change = changeOf(totalNow, totalStart);
  // With only an account or two the list is short, so the trend takes the space.
  const roomy = view !== null && view !== undefined && view.rows.length <= 2;

  return (
    <WidgetCard index={index} label="Cash balances" className={className}>
      <WidgetHeader
        icon={<Landmark />}
        tint="sky"
        title="Cash balances"
        subtitle={`Savings and cash accounts, ${name}`}
        action={
          <Segmented
            options={options}
            value={period}
            onChange={setPeriod}
            label="Balances period"
            size="sm"
            className="hidden @md:inline-grid"
          />
        }
      />
      <Segmented
        options={options}
        value={period}
        onChange={setPeriod}
        label="Balances period"
        size="sm"
        className="mt-4 @md:hidden"
      />
      {!data ? (
        <div className="shimmer mt-5 h-[280px] rounded-2xl" />
      ) : !view || view.rows.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<Landmark />}
          title="No cash accounts"
          description="Savings and cash accounts will show their balance trend here."
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-5 flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Total across {view.rows.length} account{view.rows.length === 1 ? "" : "s"}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <Amount
                  value={totalNow}
                  notation="standard"
                  delay={0.25}
                  className="text-2xl font-semibold tracking-[-0.025em]"
                />
                <DeltaChip text={signedPercent(change.pct, 1)} better={change.delta === 0 ? null : change.delta > 0} />
              </div>
            </div>
            {roomy ? null : (
              <div className="w-24 shrink-0 @md:w-36">
                <Sparkline data={view.totals} color="hsl(var(--brand))" height={44} delay={0.3} />
              </div>
            )}
          </div>
          {roomy ? (
            <div className="mt-5">
              <Sparkline data={view.totals} color="hsl(var(--brand))" height={110} delay={0.3} />
            </div>
          ) : null}
          <ul className="-mx-2 mt-4 space-y-0.5">
            {view.rows.map((r, i) => (
              <li
                key={r.id}
                className="grid grid-cols-[minmax(0,1fr)_64px_auto] items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium leading-tight">{r.name}</p>
                  <p
                    className={cn(
                      "tabular text-[11px] leading-tight",
                      r.delta > 0 ? "text-positive" : r.delta < 0 ? "text-negative" : "text-muted-foreground",
                    )}
                  >
                    <Masked>
                      {r.delta === 0 ? "No change" : `${r.delta > 0 ? "+" : "−"}${money.compact(Math.abs(r.delta))}`}
                    </Masked>
                  </p>
                </div>
                <Sparkline
                  data={r.values}
                  height={26}
                  color={r.delta < 0 ? "hsl(var(--negative-fill))" : "hsl(var(--positive-fill))"}
                  delay={0.3 + i * 0.04}
                />
                <Masked className="tabular min-w-[64px] text-right text-[13px] font-semibold">
                  {money.compact(r.end)}
                </Masked>
              </li>
            ))}
          </ul>
        </>
      )}
    </WidgetCard>
  );
}

/* ── Where wealth sits ───────────────────────────────────────────────────── */

type Grouping = "class" | "subcategory" | "holding";
const GROUPINGS: Array<{ value: Grouping; label: string }> = [
  { value: "class", label: "Class" },
  { value: "subcategory", label: "Split" },
  { value: "holding", label: "Holding" },
];
const BANK_COLOR = "hsl(var(--viz-8))";

interface PortfolioLite {
  totalCurrentValue: number;
  holdings: Array<{ id: string; name: string; symbol: string; assetClass: string; currentValue: number; type: string }>;
}

/** Labels ETFs by what they track and lists each mutual fund on its own. */
function subcategoryOf(h: PortfolioLite["holdings"][number]) {
  if (h.assetClass === "ETF") {
    const sym = (h.symbol + h.name).toLowerCase();
    if (sym.includes("gold") || sym.includes("goldbees")) return "Gold ETF";
    if (sym.includes("silver") || sym.includes("silverbees")) return "Silver ETF";
    if (sym.includes("nifty") || sym.includes("sensex") || sym.includes("index")) return "Index ETF";
    if (sym.includes("bank")) return "Banking ETF";
    if (sym.includes("it") || sym.includes("tech")) return "IT ETF";
    return `ETF: ${h.name}`;
  }
  if (h.assetClass === "MUTUAL_FUND") return h.name;
  return getAssetClassLabel(h.assetClass);
}

export function DistributionCard({ index = 0, className }: { index?: number; className?: string }) {
  const money = useMoney();
  const { data: portfolio } = useSWR<PortfolioLite>("/api/investments");
  const { data: accounts } =
    useSWR<Array<{ id: string; name: string; type: string; balance: string }>>("/api/accounts");
  const [groupBy, setGroupBy] = React.useState<Grouping>("holding");
  const [active, setActive] = React.useState<string | null>(null);

  const bankTotal = (accounts ?? [])
    .filter((a) => ["SAVINGS", "CASH"].includes(a.type))
    .reduce((s, a) => s + Number(a.balance), 0);

  const slices = React.useMemo(() => {
    const holdings = portfolio?.holdings ?? [];
    const groups = new Map<string, { value: number; color: string; count: number }>();
    const add = (name: string, value: number, color: string) => {
      const g = groups.get(name) ?? { value: 0, color, count: 0 };
      g.value += value;
      g.count += 1;
      groups.set(name, g);
    };
    if (bankTotal > 0) add("Bank Accounts", bankTotal, BANK_COLOR);
    for (const h of holdings) {
      if (groupBy !== "class" && h.currentValue <= 0) continue;
      const color = classColor(h.assetClass);
      if (groupBy === "class") add(getAssetClassLabel(h.assetClass), h.currentValue, color);
      else if (groupBy === "subcategory") add(subcategoryOf(h), h.currentValue, color);
      else add(`${h.name} (${h.symbol})`, h.currentValue, color);
    }
    return Array.from(groups.entries())
      .filter(([, g]) => g.value > 0)
      .map(([name, g]) => ({ name, ...g }))
      .sort((a, b) => b.value - a.value);
  }, [groupBy, portfolio, bankTotal]);

  const total = slices.reduce((s, sl) => s + sl.value, 0);
  const loading = !portfolio || !accounts;
  const tiles: TreemapItem[] = slices.map((s) => ({
    key: s.name,
    label: s.name,
    value: s.value,
    color: s.color,
    caption: total > 0 ? percent(s.value / total) : undefined,
  }));

  return (
    <WidgetCard index={index} label="Where your wealth sits" className={className}>
      <WidgetHeader
        icon={<PieChart />}
        tint="violet"
        title="Where your wealth sits"
        subtitle="Bank balances and every holding at today's value"
        action={
          <Segmented
            options={GROUPINGS}
            value={groupBy}
            onChange={(v) => {
              setGroupBy(v);
              setActive(null);
            }}
            label="Group by"
            size="sm"
            className="hidden @xl:inline-grid"
          />
        }
      />
      <Segmented
        options={GROUPINGS}
        value={groupBy}
        onChange={(v) => {
          setGroupBy(v);
          setActive(null);
        }}
        label="Group by"
        size="sm"
        className="mt-4 @xl:hidden"
      />

      {loading ? (
        <div className="shimmer mt-5 h-[280px] rounded-2xl" />
      ) : slices.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<PieChart />}
          title="No assets"
          description="Add accounts or investments to see distribution."
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-5">
            <Treemap
              key={groupBy}
              items={tiles}
              height={240}
              activeKey={active}
              onActiveChange={setActive}
              delay={0.25}
              label={`Assets by ${groupBy === "class" ? "asset class" : groupBy === "subcategory" ? "subcategory" : "holding"}`}
            />
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <Fact label="Total" value={<Masked>{money.format(total)}</Masked>} />
            <Fact
              label="Largest share"
              value={slices[0] ? `${percent(slices[0].value / total)} · ${slices[0].name}` : "—"}
            />
          </dl>
          <ul
            className="-mx-2 mt-3 max-h-[260px] space-y-0.5 overflow-y-auto pr-1 scrollbar-thin"
            onPointerLeave={() => setActive(null)}
          >
            {slices.map((s) => (
              <li
                key={s.name}
                onPointerEnter={() => setActive(s.name)}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors",
                  active === s.name ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[13px]">{s.name}</span>
                <Masked className="tabular text-[12px] font-semibold">{money.compact(s.value)}</Masked>
                <span className="tabular w-12 text-right text-[11px] text-muted-foreground">
                  {total > 0 ? percent(s.value / total, 1) : "—"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </WidgetCard>
  );
}
