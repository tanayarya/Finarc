"use client";

import * as React from "react";
import useSWR from "swr";
import { Split } from "lucide-react";
import type { WealthDrivers } from "@/lib/finance/wealth-drivers";
import { Amount, Masked, useMoney, usePrivacy } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { DriverFan, type FanPoint } from "@/components/charts/driver-fan";
import { EmptyState } from "@/components/ui/empty-state";
import { buildRangeQuery, customSpan, type RangeValue } from "@/components/dashboard/range-picker";
import { cn } from "@/lib/utils";
import { BUCKET } from "./report-data";

const CAUSES = [
  { key: "loans", label: "Loans paid down", color: BUCKET.debt.color, hint: "What your loans shrank by" },
  { key: "saved", label: "Saved", color: BUCKET.kept.color, hint: "Income you kept or invested" },
  { key: "market", label: "Investments", color: "hsl(var(--viz-2))", hint: "Growth, interest and dividends" },
] as const;

/** Why net worth moved: money kept, investments growing, loans shrinking. */
export function DriversCard({
  range,
  index = 0,
  className,
}: {
  range: RangeValue;
  index?: number;
  className?: string;
}) {
  const span = customSpan(range);
  const money = useMoney();
  const { hidden } = usePrivacy();
  const { data, error } = useSWR<WealthDrivers>(
    `/api/reports/networth-drivers${span ? `?${buildRangeQuery(range)}` : ""}`,
    { keepPreviousData: true },
  );
  const [active, setActive] = React.useState<number | null>(null);

  const points = React.useMemo<FanPoint[]>(
    () =>
      (data?.points ?? []).map((p) => ({
        key: p.dateRaw,
        label: p.date,
        values: { saved: p.saved, market: p.market, loans: p.loans },
        total: p.saved + p.market + p.loans,
      })),
    [data],
  );
  if (error && !data) return null;

  // A point picked in a longer range may be gone in this one.
  const point = points[active ?? points.length - 1] ?? points[points.length - 1];
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");
  // A cause that never moved (no loans, no investments) is left out.
  const causes = CAUSES.filter((c) => points.some((p) => Math.abs(p.values[c.key]) >= 1));

  return (
    <WidgetCard index={index} label="Why it changed" className={className}>
      <WidgetHeader
        icon={<Split />}
        tint="teal"
        title="Why it changed"
        subtitle={points.length > 1 ? `Net worth since ${points[0].label}, split by cause` : "Net worth, split by cause"}
      />
      {!data ? (
        <div className="shimmer mt-5 h-[260px] rounded-2xl" />
      ) : points.length < 2 || causes.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<Split />}
          title="Not enough history yet"
          description="Once two month-ends are recorded, this shows what moved your net worth."
          className="mt-4"
        />
      ) : (
        <div className="mt-5 grid gap-x-8 gap-y-5 @3xl:grid-cols-[230px_minmax(0,1fr)]">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {active !== null
                ? `By ${point.label}`
                : span
                  ? `Change since ${points[0].label}`
                  : `Change in ${points.length - 1} month${points.length === 2 ? "" : "s"}`}
            </p>
            <Amount
              value={point.total}
              signDisplay="exceptZero"
              delay={0.2}
              className={cn(
                "mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]",
                point.total < 0 && "text-negative",
              )}
            />
            <dl className="mt-4 space-y-3">
              {[...causes].reverse().map((c) => {
                const value = point.values[c.key];
                return (
                  <div key={c.key} className="flex items-start gap-2.5">
                    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: c.color }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <dt className="text-[13px] font-medium leading-tight">{c.label}</dt>
                      <dd className="text-[11px] text-muted-foreground">
                        {c.key === "market" && active === null && data.payouts > 0 ? (
                          <>
                            Includes <Masked className="tabular">{money.compact(data.payouts)}</Masked> interest and dividends
                            paid out
                          </>
                        ) : (
                          c.hint
                        )}
                      </dd>
                    </div>
                    <dd
                      className={cn(
                        "tabular shrink-0 text-[13px] font-semibold leading-tight",
                        value < 0 && "text-negative",
                      )}
                    >
                      <Masked>{`${sign(value)}${money.compact(Math.abs(value))}`}</Masked>
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
          <DriverFan
            points={points}
            series={causes.map(({ key, label, color }) => ({ key, label, color }))}
            activeIndex={active}
            onActiveChange={setActive}
            formatAxis={(v) => (hidden ? "••" : `${sign(v)}${money.compact(Math.abs(v))}`)}
            describe={(p) =>
              hidden
                ? `${p.label}: amounts hidden`
                : `${p.label}: ${sign(p.total)}${money.format(Math.abs(p.total))} in all; ${causes
                    .map((c) => `${c.label.toLowerCase()} ${sign(p.values[c.key])}${money.format(Math.abs(p.values[c.key]))}`)
                    .join(", ")}`
            }
            delay={0.25}
            label="Change in net worth split into savings, investments and loans"
          />
        </div>
      )}
      {data && data.broughtIn > 0 && points.length > 1 ? (
        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          Leaves out <Masked className="tabular font-medium text-foreground">{money.compact(data.broughtIn)}</Masked> of
          investments you added as already owned.
        </p>
      ) : null}
    </WidgetCard>
  );
}
