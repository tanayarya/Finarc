"use client";

import * as React from "react";
import Link from "next/link";
import { differenceInCalendarDays, format } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { AlertTriangle, CalendarClock, CheckCircle2, Gauge, Inbox, Loader2 } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { useMounted } from "@/components/kit/hooks";
import { TINTS, type Tint } from "@/components/kit/widget";
import { RangePicker, type RangeValue } from "./range-picker";
import { cn } from "@/lib/utils";

function greetingFor(hour: number) {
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

  // One compact band: the greeting carries what needs attention beside it and
  // the range sits on the same line on wide screens, so the first cards start
  // higher up the page.
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
      <div className="min-w-0">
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
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2
            className="text-[24px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]"
            suppressHydrationWarning
          >
            {mounted ? greetingFor(now.getHours()) : "Overview"}
          </h2>
          {data ? <AttentionLine data={data} /> : <div className="shimmer h-7 w-36 rounded-full" />}
        </div>
      </div>

      <RangePicker value={range} onChange={onRangeChange} className="lg:shrink-0" />
    </div>
  );
}

interface AttentionChip {
  key: string;
  tint: Tint;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  href: string;
}

/** "You have 2 due this week, 1 over budget and 3 to review", each a link. */
function AttentionLine({ data }: { data: DashboardData }) {
  const reduce = useReducedMotion();
  const today = new Date();

  const recurringDue = data.upcomingRecurring.filter(
    (r) => r.type !== "INCOME" && differenceInCalendarDays(new Date(r.date), today) <= 7,
  ).length;
  const cardsDue = data.creditObligations.filter(
    (c) => c.daysUntilDue != null && c.daysUntilDue <= 7 && Number(c.balance) > 0,
  ).length;
  const due = recurringDue + cardsDue;
  const over = data.budgets.filter((b) => b.status === "OVER_BUDGET").length;
  const near = data.budgets.filter((b) => b.status === "NEAR_LIMIT").length;
  const reviews = data.maturedHoldings.length + data.savingsInterestReviews.length + data.bondInterestReviews.length;

  const chips: AttentionChip[] = [];
  if (due > 0)
    chips.push({
      key: "due",
      tint: "coral",
      icon: CalendarClock,
      text: `${due} due this week`,
      href: "#upcoming",
    });
  if (over > 0)
    chips.push({
      key: "over",
      tint: "negative",
      icon: AlertTriangle,
      text: `${over} over budget`,
      href: "/budgets",
    });
  if (near > 0)
    chips.push({
      key: "near",
      tint: "caution",
      icon: Gauge,
      text: `${near} near limit`,
      href: "/budgets",
    });
  if (reviews > 0)
    chips.push({
      key: "reviews",
      tint: "brand",
      icon: Inbox,
      text: `${reviews} to review`,
      href: "#reviews",
    });

  return (
    <div role="group" aria-label="Needs your attention" className="flex min-w-0 flex-wrap items-center gap-1.5 md:mt-1">
      {chips.length === 0 ? (
        <motion.span
          initial={reduce ? false : { opacity: 0, y: 6, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 26, delay: 0.15 }}
          className="relative inline-flex h-7 items-center gap-1.5 overflow-hidden rounded-full px-2.5 text-xs font-semibold text-positive"
        >
          <span aria-hidden className="absolute inset-0 bg-positive-fill opacity-[0.12]" />
          <CheckCircle2 className="relative h-3.5 w-3.5" aria-hidden />
          <span className="relative">All caught up</span>
          <span className="sr-only">. Nothing needs your attention.</span>
        </motion.span>
      ) : (
        <>
          <span className="sr-only">You have</span>
          {chips.map((chip, i) => {
            const Icon = chip.icon;
            const color = TINTS[chip.tint];
            return (
              <motion.span
                key={chip.key}
                initial={reduce ? false : { opacity: 0, y: 6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 26,
                  delay: 0.15 + i * 0.07,
                }}
              >
                <Link
                  href={chip.href}
                  className={cn(
                    "relative inline-flex h-7 items-center gap-1.5 overflow-hidden rounded-full px-2.5 text-xs font-semibold transition-transform hover:-translate-y-px active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  )}
                  style={{ color: color.text }}
                >
                  <span aria-hidden className="absolute inset-0 opacity-[0.14]" style={{ background: color.fill }} />
                  <Icon className="relative h-3.5 w-3.5" />
                  <span className="relative">{chip.text}</span>
                </Link>
              </motion.span>
            );
          })}
        </>
      )}
    </div>
  );
}
