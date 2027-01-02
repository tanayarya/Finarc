"use client";

import * as React from "react";
import { buildRangeQuery, type RangeValue } from "@/components/dashboard/range-picker";
import { AttentionList, useAttention } from "@/components/dashboard/attention-deck";
import { OverviewHeader } from "@/components/dashboard/overview-header";
import { HeroCard } from "@/components/dashboard/hero-card";
import { RunwayCard } from "@/components/dashboard/runway-card";
import { KpiTiles } from "@/components/dashboard/kpi-tiles";
import { CashFlowCard } from "@/components/dashboard/cash-flow-card";
import { BalanceAheadCard } from "@/components/dashboard/balance-ahead-card";
import { CategoryCard } from "@/components/dashboard/category-card";
import { BudgetCard } from "@/components/dashboard/budget-card";
import { UpcomingCard } from "@/components/dashboard/upcoming-card";
import { LiabilitiesCard } from "@/components/dashboard/liabilities-card";
import { ActivityCard } from "@/components/dashboard/activity-card";
import { PortfolioCard } from "@/components/dashboard/portfolio-card";
import { AccountMixCard } from "@/components/dashboard/account-mix-card";
import { ReviewAlerts } from "@/components/dashboard/review-alerts";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { PrivacyProvider } from "@/components/kit/money";
import { useDashboard, type DashboardData } from "@/hooks/use-data";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const [range, setRange] = React.useState<RangeValue>({ kind: "MONTH" });
  const query = buildRangeQuery(range);
  const { data, isLoading, mutate } = useDashboard(query);
  const maintenanceRequested = React.useRef(false);

  // Keep the last range on screen while the next one loads, so figures roll
  // from old to new values instead of flashing back to a skeleton.
  const lastData = React.useRef<DashboardData | undefined>(undefined);
  if (data) lastData.current = data;
  const view = data ?? lastData.current;
  const refreshing = !data && isLoading && Boolean(view);
  const attention = useAttention(view);

  React.useEffect(() => {
    // Scheduled maintenance normally handles due rules. This is a quiet fallback
    // for home-server installs or a missed cron run, deliberately after the
    // dashboard data has rendered so it never holds up the initial view.
    if (!data || maintenanceRequested.current) return;
    maintenanceRequested.current = true;
    void fetch("/api/recurring/materialize", { method: "POST" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<{ data?: { materialized?: number } }>;
      })
      .then((response) => {
        if ((response?.data?.materialized ?? 0) > 0) void mutate();
      })
      .catch(() => {});
  }, [data, mutate]);

  const incomeDelta = computeDelta(
    Number(view?.summary.income ?? 0),
    Number(view?.summary.previousIncome ?? 0)
  );
  const expenseDelta = computeDelta(
    Number(view?.summary.expense ?? 0),
    Number(view?.summary.previousExpense ?? 0)
  );

  return (
    <PrivacyProvider>
      <div className="space-y-5 md:space-y-6">
        <OverviewHeader attention={attention} range={range} onRangeChange={setRange} refreshing={refreshing} />

        {!view ? (
          <DashboardSkeleton />
        ) : (
          <div className={cn("transition-opacity duration-300", refreshing && "opacity-70")}>
            <ReviewAlerts data={view} onDone={() => mutate()} />

            <div className="grid grid-cols-1 gap-4 md:grid-flow-row-dense md:grid-cols-2 md:gap-5 xl:grid-cols-12">
              <HeroCard
                index={0}
                summary={view.summary}
                rangeLabel={view.range.label}
                className="md:col-span-2 xl:col-span-8"
              />
              <AttentionList {...attention} className="md:hidden" />
              <RunwayCard index={1} className="xl:col-span-4" />
              <KpiTiles
                startIndex={2}
                data={view}
                incomeDelta={incomeDelta}
                expenseDelta={expenseDelta}
                className="md:col-span-2 xl:col-span-12"
              />
              <CashFlowCard
                index={6}
                series={view.series}
                summary={view.summary}
                rangeLabel={view.range.label}
                className="md:col-span-2 xl:col-span-8"
              />
              <CategoryCard index={7} data={view.categoryBreakdown} className="xl:col-span-4" />
              <BalanceAheadCard index={8} className="md:col-span-2 xl:col-span-12" />
              <BudgetCard index={8} data={view.budgets} className="xl:col-span-4" />
              <UpcomingCard
                index={9}
                upcomingRecurring={view.upcomingRecurring}
                creditObligations={view.creditObligations}
                className="xl:col-span-4"
              />
              <LiabilitiesCard index={10} data={view.creditObligations} className="md:col-span-2 xl:col-span-4" />
              <ActivityCard index={11} transactions={view.recentTransactions} className="md:col-span-2 xl:col-span-8" />
              <PortfolioCard index={12} portfolio={view.portfolio} className="md:col-span-2 xl:col-span-4" />
              <AccountMixCard index={13} data={view.accountDistribution} className="md:col-span-2 xl:col-span-12" />
            </div>
          </div>
        )}
      </div>
    </PrivacyProvider>
  );
}

function computeDelta(current: number, previous: number) {
  if (!previous) return current > 0 ? 1 : 0;
  return (current - previous) / previous;
}
