"use client";

import * as React from "react";
import useSWR, { mutate } from "swr";
import { BarChart3, CandlestickChart, Landmark, LayoutGrid, LineChart, List, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PrivacyProvider } from "@/components/kit/money";
import { Segmented } from "@/components/kit/segmented";
import { useAccounts } from "@/hooks/use-data";
import { cn } from "@/lib/utils";
import { BuyDialog } from "@/components/investments/buy-dialog";
import { SellDialog } from "@/components/investments/sell-dialog";
import { AddQuantityDialog } from "@/components/investments/add-quantity-dialog";
import { EditHoldingDialog } from "@/components/investments/edit-holding-dialog";
import { SipDialog } from "@/components/investments/sip-dialog";
import {
  AllocationCard,
  ContributionsCard,
  FixedIncomeCard,
  HOLDING_FILTERS,
  HoldingCard,
  HoldingsTable,
  PerformanceCard,
  PortfolioCard,
  isFixedIncome,
  type HoldingActions,
  type HoldingFilter,
  type HoldingItem,
  type PortfolioData,
} from "@/components/investments/investments-overview";
import { BenchmarkCard, MaturityCard, upcomingMaturities } from "@/components/investments/insight-cards";
import { TargetMixCard } from "@/components/investments/target-mix-card";
import { useCurrency } from "@/components/currency-provider";
import { benchmarkFor } from "@/lib/finance/benchmarks";
import type { BenchmarkReport } from "@/lib/services/benchmark";

/** Priced by the market, so there is an index to compare them with. */
const MARKET_TYPES = ["STOCK", "MUTUAL_FUND", "COMMODITY"];

export default function InvestmentsPage() {
  return (
    <PrivacyProvider>
      <InvestmentsView />
    </PrivacyProvider>
  );
}

function InvestmentsView() {
  const { data, error, isLoading } = useSWR<PortfolioData>("/api/investments");
  const { data: accounts } = useAccounts();
  // Null for currencies without an index, and when the index can't be reached.
  const { data: benchmark, isLoading: benchmarkLoading } = useSWR<BenchmarkReport | null>("/api/investments/benchmark");
  const { currency } = useCurrency();
  const [buyOpen, setBuyOpen] = React.useState(false);
  const [sellHolding, setSellHolding] = React.useState<HoldingItem | null>(null);
  const [addHolding, setAddHolding] = React.useState<HoldingItem | null>(null);
  const [editHolding, setEditHolding] = React.useState<HoldingItem | null>(null);
  const [sipHolding, setSipHolding] = React.useState<HoldingItem | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [filter, setFilter] = React.useState<HoldingFilter>("all");
  const [viewMode, setViewMode] = React.useState<"grid" | "list">(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("finarc_inv_view") as "grid" | "list") ?? "grid";
    }
    return "grid";
  });

  React.useEffect(() => {
    localStorage.setItem("finarc_inv_view", viewMode);
  }, [viewMode]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await fetch("/api/investments/refresh", { method: "POST" });
      toast.success("Prices updated");
      mutate("/api/investments");
    } catch {
      toast.error("Failed to refresh");
    } finally {
      setRefreshing(false);
    }
  };

  const holdings = data?.holdings ?? [];
  const actions: HoldingActions = {
    onSell: setSellHolding,
    onAdd: setAddHolding,
    onEdit: setEditHolding,
    onSip: setSipHolding,
  };
  // Bank balances join the allocation's "With cash" view, as in the wealth split before.
  const cash = (accounts ?? [])
    .filter((a) => ["SAVINGS", "CASH"].includes(a.type))
    .map((a) => ({ id: a.id, name: a.name, balance: Number(a.balance) }));

  const filters = HOLDING_FILTERS.map((f) => ({ ...f, count: holdings.filter(f.test).length })).filter(
    (f) => f.value === "all" || f.count > 0,
  );
  const current = filters.find((f) => f.value === filter) ?? filters[0];
  const shown = holdings.filter(current.test).sort((a, b) => b.currentValue - a.currentValue);
  const fixedTable = ["bonds", "fd", "rd", "pf"].includes(current.value);
  const portfolioValue = holdings.reduce((s, h) => s + Math.max(0, h.currentValue), 0);
  const hasFixed = holdings.some(isFixedIncome);
  // Holds the card's place while index prices arrive, so the cards below don't jump.
  const awaitingIndex =
    benchmarkLoading && !!benchmarkFor(currency) && holdings.some((h) => MARKET_TYPES.includes(h.type));
  const hasMaturities = upcomingMaturities(holdings).length > 0;
  const empty = !isLoading && !error && holdings.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        {/* Phones: title and actions share one row; the description is for wider screens. */}
        <div className="min-w-0">
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Investments</h2>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Track stocks, mutual funds, bonds, FDs, and provident fund.
          </p>
        </div>
        {empty ? null : (
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" className="gap-1.5 max-sm:h-10 max-sm:w-10 max-sm:rounded-full max-sm:px-0" onClick={onRefresh} disabled={refreshing} aria-label="Refresh prices">
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} /> <span className="max-sm:sr-only">Refresh</span>
            </Button>
            <Button className="gap-1.5 max-sm:h-10 max-sm:w-10 max-sm:rounded-full max-sm:px-0" onClick={() => setBuyOpen(true)} aria-label="Buy / Add">
              <Plus className="h-4 w-4" /> <span className="max-sm:sr-only">Buy / Add</span>
            </Button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="Loading investments">
          <div className="grid gap-4 md:gap-5 xl:grid-cols-12">
            <div className="shimmer h-[460px] rounded-card xl:col-span-8" />
            <div className="shimmer h-[460px] rounded-card xl:col-span-4" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="shimmer h-[280px] rounded-card" />
            ))}
          </div>
        </div>
      ) : error ? (
        <EmptyState
          art="chart"
          icon={<BarChart3 />}
          title="Couldn't load investments"
          description="Your holdings have not been changed. Try loading the portfolio again."
          action={<Button onClick={() => mutate("/api/investments")}>Try again</Button>}
        />
      ) : empty ? (
        <EmptyState
          art="chart"
          icon={<BarChart3 />}
          title="No investments yet"
          description="Buy stocks, mutual funds, bonds, FDs, or add PF contributions."
          hints={[
            { icon: <CandlestickChart />, label: "Stocks & ETFs" },
            { icon: <LineChart />, label: "Mutual funds" },
            { icon: <Landmark />, label: "FDs & bonds" },
          ]}
          action={
            <Button className="gap-1.5" onClick={() => setBuyOpen(true)}>
              <Plus className="h-4 w-4" /> Add investment
            </Button>
          }
        />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
            <PortfolioCard data={data} className="xl:col-span-8" />
            <AllocationCard holdings={holdings} cash={cash} className="xl:col-span-4" />
            <PerformanceCard holdings={holdings} className={hasFixed ? "xl:col-span-7" : "xl:col-span-6"} />
            {hasFixed ? (
              <FixedIncomeCard holdings={holdings} className="xl:col-span-5" />
            ) : (
              <ContributionsCard holdings={holdings} className="xl:col-span-6" />
            )}
            {/* Which of these show depends on what is held, so each row fills itself. */}
            {fillRows([
              benchmark
                ? (c) => <BenchmarkCard key="index" report={benchmark} index={4} className={c} />
                : awaitingIndex
                  ? (c) => <div key="index" className={cn("shimmer min-h-[300px] rounded-card", c)} aria-hidden />
                  : null,
              (c) => <TargetMixCard key="mix" holdings={holdings} index={5} className={c} />,
              hasFixed
                ? (c) => (
                    <ContributionsCard
                      key="added"
                      holdings={holdings}
                      chartHeight="var(--added-height)"
                      className={cn(c, "[--added-height:160px]", hasMaturities && "xl:[--added-height:270px]")}
                    />
                  )
                : null,
              hasMaturities ? (c) => <MaturityCard key="maturity" holdings={holdings} index={6} className={c} /> : null,
            ])}
          </div>

          <section className="space-y-3" aria-labelledby="holdings-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="holdings-title" className="text-sm font-semibold">
                Holdings
                <span className="tabular ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {holdings.length}
                </span>
              </h3>
              <div className="flex min-w-0 max-w-full items-center gap-2">
                <Segmented
                  size="sm"
                  label="Show holdings"
                  value={current.value}
                  onChange={setFilter}
                  className="min-w-0"
                  options={filters.map((f) => ({
                    value: f.value,
                    label: f.label,
                    count: f.value === "all" ? undefined : f.count,
                  }))}
                />
                <div
                  className="flex shrink-0 rounded-full border border-border bg-card p-1"
                  role="group"
                  aria-label="Layout"
                >
                  {(
                    [
                      { mode: "grid", label: "Grid view", Icon: LayoutGrid },
                      { mode: "list", label: "List view", Icon: List },
                    ] as const
                  ).map(({ mode, label, Icon }) => (
                    <Tooltip key={mode}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={label}
                          aria-pressed={viewMode === mode}
                          onClick={() => setViewMode(mode)}
                          className={cn(
                            "grid h-6 w-6 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            viewMode === mode
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>{label}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              </div>
            </div>

            {viewMode === "grid" ? (
              <ul key={current.value} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {shown.map((h, i) => (
                  <HoldingCard
                    key={h.id}
                    holding={h}
                    index={i}
                    share={portfolioValue > 0 ? h.currentValue / portfolioValue : 0}
                    {...actions}
                  />
                ))}
              </ul>
            ) : (
              <HoldingsTable holdings={shown} mode={fixedTable ? "fixedIncome" : "market"} {...actions} />
            )}
          </section>
        </>
      ) : null}

      <BuyDialog open={buyOpen} onOpenChange={setBuyOpen} />
      <SellDialog
        open={Boolean(sellHolding)}
        onOpenChange={(o) => {
          if (!o) setSellHolding(null);
        }}
        holding={sellHolding}
      />
      <AddQuantityDialog
        open={Boolean(addHolding)}
        onOpenChange={(o) => {
          if (!o) setAddHolding(null);
        }}
        holding={addHolding}
      />
      <EditHoldingDialog
        open={Boolean(editHolding)}
        onOpenChange={(o) => {
          if (!o) setEditHolding(null);
        }}
        holding={editHolding}
      />
      <SipDialog
        open={Boolean(sipHolding)}
        onOpenChange={(o) => {
          if (!o) setSipHolding(null);
        }}
        holding={sipHolding}
      />
    </div>
  );
}

/** Lays cards out two to a row (7 + 5); one left over takes the whole row. */
function fillRows(cards: Array<((className: string) => React.ReactNode) | null>) {
  const shown = cards.filter((card): card is NonNullable<typeof card> => card !== null);
  return shown.map((card, i) =>
    card(i === shown.length - 1 && i % 2 === 0 ? "xl:col-span-12" : i % 2 === 0 ? "xl:col-span-7" : "xl:col-span-5"),
  );
}
