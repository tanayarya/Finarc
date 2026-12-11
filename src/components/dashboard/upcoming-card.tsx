"use client";

import * as React from "react";
import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { CalendarClock } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Masked, useMoney } from "@/components/kit/money";
import { EmptyNote, MoreLink, WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { cn } from "@/lib/utils";

/** Rows shown before the "+N more" footer, so the card matches its neighbours. */
const VISIBLE = 5;
const HORIZON = 14;

interface UpcomingItem {
  key: string;
  name: string;
  date: Date;
  dayOffset: number;
  kind: "INCOME" | "EXPENSE" | "TRANSFER" | "DUE";
  detail: string;
  amount?: string;
  dueLabel?: string;
  daysUntilDue?: number | null;
}

const KIND_COLOR: Record<UpcomingItem["kind"], string> = {
  INCOME: "hsl(var(--positive-fill))",
  EXPENSE: "hsl(var(--negative-fill))",
  TRANSFER: "hsl(var(--brand))",
  DUE: "hsl(var(--caution-fill))",
};

export function UpcomingCard({
  upcomingRecurring,
  creditObligations,
  index = 0,
  className,
}: {
  upcomingRecurring: DashboardData["upcomingRecurring"];
  creditObligations: DashboardData["creditObligations"];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const reduce = useReducedMotion();
  const [active, setActive] = React.useState<string | null>(null);
  const today = startOfDay(new Date());

  const items = React.useMemo<UpcomingItem[]>(() => {
    const recurring = upcomingRecurring.slice(0, 4).map((r, i) => {
      const date = new Date(r.date);
      return {
        key: `r-${r.ruleId}-${i}`,
        name: r.name,
        date,
        dayOffset: differenceInCalendarDays(date, today),
        kind: r.type,
        detail: `Recurring · ${r.type === "INCOME" ? "Income" : r.type === "EXPENSE" ? "Expense" : "Transfer"}`,
        amount: r.amount,
      } satisfies UpcomingItem;
    });
    const dues = creditObligations
      .filter((c) => c.dueDay)
      .sort((a, b) => (a.daysUntilDue ?? 999) - (b.daysUntilDue ?? 999))
      .slice(0, 3)
      .map((c) => {
        const date = c.dueDate ? new Date(c.dueDate) : addDays(today, c.daysUntilDue ?? HORIZON);
        return {
          key: `d-${c.id}`,
          name: c.name,
          date,
          dayOffset: c.daysUntilDue ?? differenceInCalendarDays(date, today),
          kind: "DUE" as const,
          detail: c.type === "LOAN" ? "Loan due" : "Card due",
          dueLabel: c.dueDate ? format(new Date(c.dueDate), "MMM d") : `Day ${c.dueDay}`,
          daysUntilDue: c.daysUntilDue,
        } satisfies UpcomingItem;
      });
    return [...recurring, ...dues].sort((a, b) => a.date.getTime() - b.date.getTime());
    // `today` changes identity every render; the day is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [upcomingRecurring, creditObligations, today.getTime()]);

  // Stack markers that land on the same day.
  const markers = React.useMemo(() => {
    const perDay = new Map<number, number>();
    return items
      .filter((item) => item.dayOffset >= 0 && item.dayOffset <= HORIZON)
      .map((item) => {
        const level = perDay.get(item.dayOffset) ?? 0;
        perDay.set(item.dayOffset, level + 1);
        return { item, level };
      });
  }, [items]);

  return (
    <WidgetCard id="upcoming" index={index} label="Upcoming" className={cn("scroll-mt-6", className)}>
      <WidgetHeader icon={<CalendarClock />} tint="sky" title="Upcoming" subtitle="Recurring activity & due dates · next 2 weeks" />

      {items.length === 0 ? (
        <EmptyNote className="mt-5" title="Nothing due soon" description="Recurring rules and card due dates will appear here." />
      ) : (
        <>
          {/* Two-week strip with a marker per payment. */}
          <div className="mt-6 px-1" aria-hidden>
            <div className="relative h-12">
              <div className="absolute inset-x-0 top-[26px] h-1 rounded-full bg-muted" />
              <motion.div
                className="absolute left-0 top-[26px] h-1 rounded-full bg-gradient-to-r from-brand/60 to-brand/0"
                initial={{ width: reduce ? "100%" : 0 }}
                animate={{ width: "100%" }}
                transition={{ duration: 1, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
              />
              {Array.from({ length: HORIZON + 1 }).map((_, day) => (
                <span
                  key={day}
                  className={cn(
                    "absolute top-[24px] h-2 w-px -translate-x-1/2 bg-border",
                    day % 7 === 0 && "h-3 top-[23px] bg-muted-foreground/40"
                  )}
                  style={{ left: `${(day / HORIZON) * 100}%` }}
                />
              ))}
              <span className="absolute left-0 top-[36px] text-[10px] font-medium text-brand">Today</span>
              <span className="absolute left-1/2 top-[36px] -translate-x-1/2 text-[10px] text-muted-foreground">
                {format(addDays(today, 7), "MMM d")}
              </span>
              <span className="absolute right-0 top-[36px] text-[10px] text-muted-foreground">
                {format(addDays(today, HORIZON), "MMM d")}
              </span>
              {markers.map(({ item, level }, i) => (
                <motion.span
                  key={item.key}
                  className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full ring-[3px] ring-card"
                  style={{ left: `${(item.dayOffset / HORIZON) * 100}%`, top: 21 - level * 11, background: KIND_COLOR[item.kind] }}
                  initial={reduce ? false : { scale: 0, opacity: 0 }}
                  animate={{ scale: active === item.key ? 1.45 : 1, opacity: active && active !== item.key ? 0.35 : 1 }}
                  transition={{ type: "spring", stiffness: 500, damping: 22, delay: active === null ? 0.45 + i * 0.06 : 0 }}
                />
              ))}
            </div>
          </div>

          <ul className="mt-4 space-y-1" onPointerLeave={() => setActive(null)}>
            {items.slice(0, VISIBLE).map((item, i) => (
              <motion.li
                key={item.key}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.35 + i * 0.05 }}
                onPointerEnter={() => setActive(item.key)}
                className={cn("flex items-center gap-3 rounded-2xl p-2 transition-colors", active === item.key && "bg-muted")}
              >
                <div className="grid h-11 w-11 shrink-0 place-content-center rounded-xl bg-muted text-center leading-none">
                  <span className="text-[15px] font-semibold">{format(item.date, "d")}</span>
                  <span className="mt-0.5 text-[10px] uppercase text-muted-foreground">{format(item.date, "MMM")}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.name}</p>
                  <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: KIND_COLOR[item.kind] }} aria-hidden />
                    {item.kind === "DUE" ? `${item.detail} · ${item.dueLabel}` : item.detail}
                  </p>
                </div>
                {item.kind === "DUE" ? (
                  <DueBadge days={item.daysUntilDue} />
                ) : (
                  <Masked
                    className={cn(
                      "tabular shrink-0 whitespace-nowrap text-sm font-semibold",
                      item.kind === "INCOME" ? "text-positive" : item.kind === "EXPENSE" ? "text-negative" : "text-foreground"
                    )}
                  >
                    {item.kind === "INCOME" ? "+" : item.kind === "EXPENSE" ? "-" : ""}
                    {money.format(item.amount)}
                  </Masked>
                )}
              </motion.li>
            ))}
          </ul>
          {items.length > VISIBLE ? <MoreLink href="/recurring" count={items.length - VISIBLE} noun="item" /> : null}
        </>
      )}
    </WidgetCard>
  );
}

function DueBadge({ days }: { days?: number | null }) {
  const base = "shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold";
  if (days === 0) return <span className={cn(base, "bg-negative-fill/15 text-negative")}>Today</span>;
  if (days !== null && days !== undefined && days <= 2) return <span className={cn(base, "bg-caution-fill/15 text-caution")}>{days}d left</span>;
  if (days !== null && days !== undefined) return <span className={cn(base, "bg-muted text-muted-foreground")}>{days}d left</span>;
  return <span className={cn(base, "bg-muted text-muted-foreground")}>Soon</span>;
}
