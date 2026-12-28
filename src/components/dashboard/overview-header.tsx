"use client";

import * as React from "react";
import Link from "next/link";
import { addDays, differenceInCalendarDays, format } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { CheckCircle2, ChevronRight, Inbox, Loader2 } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { useMounted } from "@/components/kit/hooks";
import { Masked, useMoney } from "@/components/kit/money";
import { IconChip, TINTS, type Tint } from "@/components/kit/widget";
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

  return (
    <div className="space-y-4 md:space-y-5">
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
          <h2
            className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[32px]"
            suppressHydrationWarning
          >
            {mounted ? greetingFor(now.getHours()) : "Overview"}
          </h2>
        </div>

        <RangePicker value={range} onChange={onRangeChange} className="lg:shrink-0" />
      </div>

      {data ? <AttentionBand data={data} /> : <div className="shimmer h-[104px] rounded-card md:h-[68px]" />}
    </div>
  );
}

interface Alert {
  key: string;
  href: string;
  /** "3 due" + "this week": two lines on phones, one on wider screens. */
  lead: string;
  rest: string;
  detail: React.ReactNode;
  glyph: React.ReactNode;
}

function dayLabel(date: Date, today: Date) {
  const days = differenceInCalendarDays(date, today);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return format(date, "EEEE");
}

/** What needs attention, each with its own small picture and the first thing to act on. */
function useAlerts(data: DashboardData): Alert[] {
  const money = useMoney();
  const today = new Date();
  const alerts: Alert[] = [];

  const due = [
    ...data.upcomingRecurring.filter((r) => r.type !== "INCOME").map((r) => ({ name: r.name, date: new Date(r.date) })),
    ...data.creditObligations
      .filter((c) => c.daysUntilDue != null && Number(c.balance) > 0)
      .map((c) => ({ name: c.name, date: addDays(today, c.daysUntilDue as number) })),
  ]
    .map((item) => ({ ...item, days: differenceInCalendarDays(item.date, today) }))
    .filter((item) => item.days <= 7)
    .sort((a, b) => a.days - b.days);
  if (due.length > 0)
    alerts.push({
      key: "due",
      href: "#upcoming",
      lead: `${due.length} due`,
      rest: "this week",
      detail: `${due[0].name}, ${dayLabel(due[0].date, today)}`,
      glyph: <WeekGlyph days={due.map((d) => d.days)} />,
    });

  const over = data.budgets
    .filter((b) => b.status === "OVER_BUDGET")
    .sort((a, b) => Number(a.remaining) - Number(b.remaining));
  if (over.length > 0)
    alerts.push({
      key: "over",
      href: "/budgets",
      lead: `${over.length} over`,
      rest: "budget",
      detail: (
        <>
          {over[0].name}, <Masked>{money.compact(Number(over[0].spent) - Number(over[0].allocated))}</Masked> over
        </>
      ),
      glyph: <LapGlyph share={share(over[0])} tint="negative" />,
    });

  const near = data.budgets.filter((b) => b.status === "NEAR_LIMIT").sort((a, b) => share(b) - share(a));
  if (near.length > 0)
    alerts.push({
      key: "near",
      href: "/budgets",
      lead: `${near.length} near`,
      rest: "limit",
      detail: (
        <>
          {near[0].name}, <Masked>{money.compact(Math.max(0, Number(near[0].remaining)))}</Masked> left
        </>
      ),
      glyph: <LapGlyph share={share(near[0])} tint="caution" />,
    });

  const reviews = [
    ...data.maturedHoldings.map((h) => h.name),
    ...data.savingsInterestReviews.map((r) => r.accountName),
    ...data.bondInterestReviews.map((r) => r.name),
  ];
  if (reviews.length > 0)
    alerts.push({
      key: "reviews",
      href: "#reviews",
      lead: `${reviews.length} waiting`,
      rest: "to review",
      detail: reviews[0],
      glyph: <IconChip icon={<Inbox />} tint="brand" />,
    });

  return alerts;
}

function share(budget: DashboardData["budgets"][number]) {
  const allocated = Number(budget.allocated);
  return allocated > 0 ? Number(budget.spent) / allocated : 1;
}

function AttentionBand({ data }: { data: DashboardData }) {
  const reduce = useReducedMotion();
  const alerts = useAlerts(data);

  if (alerts.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CheckCircle2 className="h-4 w-4 text-positive" aria-hidden />
        All caught up. Nothing needs your attention.
      </p>
    );
  }

  return (
    <motion.div
      role="group"
      aria-label="Needs your attention"
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 260, damping: 28, delay: 0.08 }}
      className={cn(
        "surface grid auto-cols-fr grid-flow-col divide-x divide-border/70 overflow-hidden",
        // A single alert keeps a sensible width instead of stretching.
        alerts.length === 1 && "md:w-fit md:auto-cols-[minmax(280px,400px)]",
      )}
    >
      {alerts.map((alert) => (
        <Link
          key={alert.key}
          href={alert.href}
          className="group flex min-w-0 flex-col gap-2.5 px-3.5 py-3.5 outline-none transition-colors hover:bg-foreground/[0.025] active:bg-foreground/[0.05] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:flex-row md:items-center md:gap-4 md:px-5"
        >
          <span
            aria-hidden
            className="grid h-9 w-10 shrink-0 place-items-center justify-items-start md:justify-items-center"
          >
            {alert.glyph}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] leading-[1.35] md:truncate md:text-[15px] md:font-semibold md:tracking-tight">
              <span className="block text-[15px] font-semibold tracking-tight md:inline">{alert.lead}</span>{" "}
              <span className="text-muted-foreground md:text-foreground">{alert.rest}</span>
            </span>
            <span className="mt-0.5 hidden truncate text-[13px] text-muted-foreground md:block">{alert.detail}</span>
          </span>
          <ChevronRight
            aria-hidden
            className="hidden h-4 w-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 lg:block"
          />
        </Link>
      ))}
    </motion.div>
  );
}

/** The next seven days as bars; the days something falls due stand tall. */
function WeekGlyph({ days }: { days: number[] }) {
  const marked = new Set(days.map((d) => Math.min(6, Math.max(0, d))));
  return (
    <svg width="40" height="28" viewBox="0 0 40 28">
      {Array.from({ length: 7 }, (_, i) => {
        const h = marked.has(i) ? 26 : 9;
        return (
          <rect
            key={i}
            x={i * 6}
            y={27 - h}
            width="4"
            height={h}
            rx="2"
            fill={marked.has(i) ? TINTS.coral.fill : "hsl(var(--foreground) / 0.14)"}
          />
        );
      })}
    </svg>
  );
}

/** A budget as a ring: nearly closed when close to the limit, on a second lap once over it. */
function LapGlyph({ share: used, tint }: { share: number; tint: Tint }) {
  const over = used > 1;
  const lap = over ? Math.min(0.92, Math.max(0.12, used - 1)) : Math.max(0.04, used);
  const color = TINTS[tint].fill;
  const arc = { cx: 18, cy: 18, r: 14, fill: "none", pathLength: 1, strokeLinecap: "round" as const };
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90">
      <circle
        {...arc}
        stroke={over ? color : "hsl(var(--foreground) / 0.1)"}
        strokeOpacity={over ? 0.28 : 1}
        strokeWidth="5"
      />
      <circle {...arc} stroke={color} strokeWidth="5" strokeDasharray={`${lap} 1`} />
    </svg>
  );
}
