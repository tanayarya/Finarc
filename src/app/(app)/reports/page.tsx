"use client";

import * as React from "react";
import useSWR from "swr";
import { BarChart3 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { RangePicker, buildRangeQuery, type RangeValue } from "@/components/dashboard/range-picker";
import { PrivacyProvider } from "@/components/kit/money";
import { periodsOf, type CashflowData, type ComparisonData, type ReportData } from "@/components/reports/report-data";
import {
  IncomeSplitCard,
  PeriodCard,
  RhythmCard,
  SavingsRateCard,
  VersusCard,
} from "@/components/reports/overview-cards";
import {
  AccountActivityCard,
  BudgetScoreCard,
  CategoryMapCard,
  CategoryShiftCard,
} from "@/components/reports/spending-cards";
import {
  BridgeCard,
  FlowMapCard,
  IncomeSourcesCard,
  OutgoingsCard,
  cashflowModel,
} from "@/components/reports/cashflow-cards";
import { DriversCard } from "@/components/reports/drivers-card";
import { HabitsCard } from "@/components/reports/habits-card";
import { BalancesCard, DistributionCard, NetWorthCard } from "@/components/reports/wealth-cards";

/** The last range stays on screen, dimmed, while the next one loads. */
const KEEP = { keepPreviousData: true };

export default function ReportsPage() {
  return (
    <PrivacyProvider>
      <ReportsView />
    </PrivacyProvider>
  );
}

function ReportsView() {
  const [range, setRange] = React.useState<RangeValue>({ kind: "MONTH" });
  const [tab, setTab] = React.useState("overview");
  const query = buildRangeQuery(range);
  const { data, isLoading, error, mutate } = useSWR<ReportData>(`/api/reports/summary?${query}`, KEEP);
  const { data: comparison } = useSWR<ComparisonData>(`/api/reports/comparison?${query}`, KEEP);
  const { data: cashflow } = useSWR<CashflowData>(`/api/reports/cashflow?${query}`, KEEP);

  const refreshing = isLoading && !!data;

  const shape = React.useMemo(() => (data ? periodsOf(data) : null), [data]);
  const model = React.useMemo(() => (cashflow ? cashflowModel(cashflow) : null), [cashflow]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Reports</h2>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">{data?.range.label ?? "Loading…"}</p>
        </div>
        <RangePicker value={range} onChange={setRange} />
      </div>

      <Tabs
        value={tab}
        onValueChange={setTab}
        aria-busy={refreshing}
        className={cn("transition-opacity duration-300", refreshing && "opacity-60")}
      >
        <TabsList className="grid w-full grid-cols-4 sm:inline-grid sm:w-auto sm:grid-cols-none">
          <TabsTrigger value="overview" className="min-w-0 px-2 sm:min-w-[5.5rem] sm:px-4">
            Overview
          </TabsTrigger>
          <TabsTrigger value="spending" className="min-w-0 px-2 sm:min-w-[5.5rem] sm:px-4">
            Spending
          </TabsTrigger>
          <TabsTrigger value="cashflow" className="min-w-0 px-2 sm:min-w-[5.5rem] sm:px-4">
            Cash flow
          </TabsTrigger>
          <TabsTrigger value="wealth" className="min-w-0 px-2 sm:min-w-[5.5rem] sm:px-4">
            Wealth
          </TabsTrigger>
        </TabsList>

        {error && !data ? (
          <EmptyState
            className="mt-5"
            art="chart"
            icon={<BarChart3 />}
            title="Reports didn't load"
            description="Something went wrong while building this report."
            action={<Button onClick={() => mutate()}>Try again</Button>}
          />
        ) : null}

        <TabsContent value="overview" className="mt-5 space-y-5">
          {!data || !shape ? (
            !error ? (
              <ReportSkeleton busy={isLoading} />
            ) : null
          ) : (
            <>
              <div className="grid gap-5 lg:grid-cols-3">
                <PeriodCard
                  data={data}
                  comparison={comparison}
                  periods={shape.periods}
                  daily={shape.daily}
                  index={0}
                  className="lg:col-span-2"
                />
                <SavingsRateCard data={data} comparison={comparison} index={1} />
              </div>
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                <IncomeSplitCard cashflow={cashflow} index={2} />
                <VersusCard data={data} comparison={comparison} index={3} />
                <RhythmCard
                  periods={shape.periods}
                  daily={shape.daily}
                  index={4}
                  className="md:col-span-2 xl:col-span-1"
                />
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="spending" className="mt-5 space-y-5">
          {!data || !shape ? (
            !error ? (
              <ReportSkeleton busy={isLoading} />
            ) : null
          ) : (
            <>
              <CategoryMapCard data={data} index={0} />
              <div className="grid gap-5 lg:grid-cols-2">
                <CategoryShiftCard data={data} comparison={comparison} index={1} />
                <AccountActivityCard data={data} index={2} />
              </div>
              <HabitsCard index={3} />
              <BudgetScoreCard data={data} index={4} />
            </>
          )}
        </TabsContent>

        <TabsContent value="cashflow" className="mt-5 space-y-5">
          <FlowMapCard cashflow={cashflow} model={model} index={0} />
          <div className="grid gap-5 lg:grid-cols-5">
            <BridgeCard model={model} index={1} className="lg:col-span-3" />
            <IncomeSourcesCard model={model} index={2} className="lg:col-span-2" />
          </div>
          <OutgoingsCard model={model} index={3} />
        </TabsContent>

        <TabsContent value="wealth" className="mt-5 space-y-5">
          <NetWorthCard range={range} index={0} />
          <DriversCard range={range} index={1} />
          <div className="grid gap-5 lg:grid-cols-2">
            <BalancesCard range={range} index={2} />
            <DistributionCard index={3} />
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ReportSkeleton({ busy }: { busy: boolean }) {
  return (
    <div className="space-y-5" aria-busy={busy} aria-label="Loading report">
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="shimmer h-[420px] rounded-card lg:col-span-2" />
        <div className="shimmer h-[420px] rounded-card" />
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="shimmer h-[300px] rounded-card" />
        ))}
      </div>
    </div>
  );
}
