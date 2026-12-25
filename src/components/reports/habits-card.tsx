"use client";

import * as React from "react";
import useSWR from "swr";
import { TrendingUp } from "lucide-react";
import type { CategoryTrend } from "@/lib/finance/category-trend";
import { findHabits, habitYear, type Habit } from "@/lib/finance/habits";
import { Masked, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { UsualBand } from "@/components/charts/usual-band";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

/** Smaller moves than this are everyday noise. */
const STEADY = 0.05;
/** The one colour used, and only for spending above usual. */
const EXTRA = "hsl(var(--viz-7))";
/** Three recent months against at least three before them. */
const MONTHS_NEEDED = 6;

const monthName = (key: string, month: "short" | "long") =>
  new Date(`${key}-15T00:00:00.000Z`).toLocaleDateString("en-US", { month, timeZone: "UTC" });

type Direction = "up" | "steady" | "down";

function directionOf(h: Habit): Direction {
  if (h.before === null || h.delta === 0) return "steady";
  if (h.before > 0 && Math.abs(h.delta) / h.before < STEADY) return "steady";
  return h.delta > 0 ? "up" : "down";
}

/** How much more regular spending takes than it used to, with the year behind it as one line. */
export function HabitsCard({ index = 0, className }: { index?: number; className?: string }) {
  const money = useMoney();
  /** For spoken text, which must not give away hidden amounts. */
  const spoken = useMaskedCompact();
  const { data, error } = useSWR<CategoryTrend>("/api/reports/category-trend");
  const [active, setActive] = React.useState<number | null>(null);
  const [picked, setPicked] = React.useState<string | null>(null);
  // Ranked by how much they grew, so the ones to look at come first.
  const habits = React.useMemo(() => findHabits(data?.categories ?? []).habits, [data]);
  const growing = React.useMemo(() => habits.filter((h) => directionOf(h) === "up"), [habits]);
  const focus = habits.find((h) => h.id === picked);
  // The line is every growing habit together until one is picked.
  const year = React.useMemo(
    () => habitYear(focus ? [focus] : growing.length > 0 ? growing : habits),
    [focus, growing, habits],
  );
  if (error && !data) return null;

  const keys = data?.months ?? [];
  const months = keys.length;
  const extra = growing.reduce((sum, h) => sum + h.delta, 0);
  const total = active === null ? 0 : (year.totals[active] ?? 0);
  const over = total - year.high;
  const oneOff = year.oneOffs[0];

  const ready = data !== undefined && months >= MONTHS_NEEDED && habits.length > 0;
  const header = (
    <WidgetHeader icon={<TrendingUp />} tint="coral" title="Growing habits" subtitle="Your year against usual" />
  );
  const change = (h: Habit) => {
    const direction = directionOf(h);
    return direction === "steady" ? (
      "Steady"
    ) : (
      <Masked>{`${direction === "up" ? "+" : "−"}${money.compact(Math.abs(h.delta))}`}</Masked>
    );
  };

  return (
    <WidgetCard index={index} label="Growing habits" className={className}>
      {ready ? null : header}
      {!data ? (
        <div className="shimmer mt-5 h-[340px] rounded-2xl" />
      ) : !ready ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<TrendingUp />}
          title={months < MONTHS_NEEDED ? "Still learning your usual" : "No regular spending yet"}
          description={
            months < MONTHS_NEEDED
              ? `This needs ${MONTHS_NEEDED} full months of spending. ${months === 0 ? "None" : months} recorded so far.`
              : "Categories you spend on most months will show here when they grow."
          }
          className="mt-4"
        />
      ) : (
        <>
          <div className="grid gap-x-8 gap-y-4 @3xl:grid-cols-[minmax(270px,auto)_minmax(0,1fr)] @3xl:items-center">
            <div className="min-w-0">
              {header}
              <div className="mt-3">
                <p className="text-[32px] font-semibold leading-9 tracking-[-0.035em]">
                  {active !== null ? (
                    <Masked className="tabular">{money.compact(total)}</Masked>
                  ) : focus ? (
                    <span className="tabular">{change(focus)}</span>
                  ) : growing.length > 0 ? (
                    <Masked className="tabular">{`+${money.compact(extra)}`}</Masked>
                  ) : (
                    "Steady"
                  )}
                </p>
                <p className="text-[13px] leading-5 text-muted-foreground">
                  {active !== null ? (
                    <>
                      in {monthName(keys[active], "long")},{" "}
                      {over > 0 ? (
                        <span className="font-medium text-foreground">
                          <Masked className="tabular">{money.compact(over)}</Masked> above usual
                        </span>
                      ) : total < year.low ? (
                        "below usual"
                      ) : (
                        "as usual"
                      )}
                    </>
                  ) : focus ? (
                    <>
                      {directionOf(focus) === "up" ? "more a month on " : directionOf(focus) === "down" ? "less a month on " : "each month on "}
                      <span className="font-medium text-foreground">{focus.name}</span>
                    </>
                  ) : growing.length > 0 ? (
                    <>
                      more a month, {growing.length === 1 ? "all" : growing[0].delta > extra / 2 ? "mostly" : "most of it"}{" "}
                      <span className="font-medium text-foreground">{growing[0].name}</span>
                    </>
                  ) : (
                    "No habit is growing right now"
                  )}
                </p>
              </div>
            </div>
            {/* Five in view and the edge of a sixth, so it is plain there are more to scroll to. */}
            <ul
              aria-label="Habits, fastest growing first. Pick one to see its year."
              className={cn(
                "no-scrollbar -mx-1 grid auto-cols-[calc((100%-1.25rem)/3.2)] grid-flow-col gap-2 overflow-x-auto overscroll-x-contain p-1 @3xl:grid-rows-1",
                habits.length > 3 ? "grid-rows-2" : "grid-rows-1",
                habits.length > 5
                  ? "@3xl:auto-cols-[calc((100%-2.5rem)/5.3)]"
                  : "@3xl:auto-cols-[calc((100%-2.5rem)/5)] @3xl:justify-end",
              )}
            >
              {habits.map((h) => {
                const on = h.id === focus?.id;
                return (
                  <li key={h.id} className="min-w-0">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={(e) => {
                        // Brings a tile cut off at the edge fully into view, without moving the page.
                        e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
                        setActive(null);
                        setPicked(on ? null : h.id);
                      }}
                      className={cn(
                        "flex h-full w-full flex-col items-start rounded-2xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @3xl:px-4 @3xl:py-3.5",
                        on ? "bg-foreground text-background" : "bg-muted/60 hover:bg-muted",
                      )}
                    >
                      <span className={cn("w-full truncate text-xs", on ? "opacity-75" : "text-muted-foreground")}>
                        {h.name}
                      </span>
                      <span
                        className={cn(
                          "tabular mt-0.5 text-[15px] font-semibold tracking-[-0.01em] @3xl:mt-1 @3xl:text-lg @3xl:leading-6",
                          !on && directionOf(h) !== "up" && "text-muted-foreground",
                        )}
                      >
                        {change(h)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <UsualBand
            key={focus?.id ?? "all"}
            className="mt-4 h-[180px] @2xl:h-[220px]"
            label={`Spending on ${focus ? focus.name : "growing habits"}, month by month`}
            points={keys.map((k, i) => ({ key: k, label: monthName(k, "short"), value: year.totals[i] ?? 0 }))}
            low={year.low}
            high={year.high}
            bandLabel={
              <span>
                Usual,{" "}
                <Masked className="tabular">{`${money.compact(year.low)} to ${money.compact(year.high)}`}</Masked> a month
                {oneOff ? (
                  <>
                    . Leaves out a one-off <Masked className="tabular">{money.compact(oneOff.amount)}</Masked> on{" "}
                    {oneOff.name} in {monthName(keys[oneOff.month], "long")}
                    {year.oneOffs.length > 1 ? ` and ${year.oneOffs.length - 1} more` : ""}
                  </>
                ) : null}
              </span>
            }
            color={EXTRA}
            activeIndex={active}
            onActiveChange={setActive}
            describe={(i) =>
              i === null
                ? (focus ? [focus] : growing).map((h) => `${h.name}: ${spoken(Math.abs(h.delta))} ${h.delta < 0 ? "less" : "more"} a month than usual`).join(". ")
                : `${monthName(keys[i], "long")}: ${spoken(year.totals[i] ?? 0)}, ${
                    (year.totals[i] ?? 0) > year.high ? "above" : (year.totals[i] ?? 0) < year.low ? "below" : "within"
                  } the usual range`
            }
            delay={focus ? 0 : 0.2}
          />
        </>
      )}
    </WidgetCard>
  );
}
