"use client";

import * as React from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { useMounted } from "@/components/kit/hooks";
import { AttentionDeck, useAttention } from "./attention-deck";
import { RangePicker, type RangeValue } from "./range-picker";

export function greetingFor(hour: number) {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function OverviewHeader({
  data,
  range,
  onRangeChange,
  refreshing,
}: {
  data?: DashboardData;
  range: RangeValue;
  onRangeChange: (value: RangeValue) => void;
  refreshing: boolean;
}) {
  const mounted = useMounted();
  const now = new Date();
  const attention = useAttention(data);

  return (
    <div className="flex flex-col gap-3 md:gap-4 xl:flex-row xl:items-end xl:gap-5">
      <div className="flex min-w-0 flex-1 items-end justify-between gap-3">
        <div className="min-w-0 shrink">
          <p className="flex items-center gap-2 text-xs text-muted-foreground md:text-sm" suppressHydrationWarning>
            {mounted ? format(now, "EEEE, d MMMM") : " "}
            <span aria-live="polite" className="inline-flex items-center gap-1.5">
              {refreshing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  <span className="text-xs">Updating</span>
                </>
              ) : null}
            </span>
            {attention.dismissed > 0 && !refreshing ? (
              <button
                type="button"
                onClick={attention.restore}
                className="rounded-full font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                Show {attention.dismissed} hidden
              </button>
            ) : null}
          </p>
          <h2
            className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]"
            suppressHydrationWarning
          >
            {mounted ? greetingFor(now.getHours()) : "Overview"}
          </h2>
        </div>

        <AttentionDeck alerts={attention.alerts} onDismiss={attention.dismiss} />
      </div>

      <RangePicker value={range} onChange={onRangeChange} className="xl:shrink-0" />
    </div>
  );
}
