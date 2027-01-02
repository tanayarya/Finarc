"use client";

import * as React from "react";
import { addDays, endOfMonth, isSameDay, startOfDay, startOfMonth, startOfToday, subMonths } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { spanLabel, type DaySpan } from "@/lib/day-span";
import { cn } from "@/lib/utils";

/** Whole years offered as one-tap choices, newest first. */
const PAST_YEARS = 3;

interface QuickSpan {
  label: string;
  span: DaySpan;
}

/** Two rows of one-tap ranges: recent ones, then whole past years. */
function quickSpans(today: Date): [QuickSpan[], QuickSpan[]] {
  const lastMonth = subMonths(today, 1);
  const back = (months: number): DaySpan => ({ from: addDays(subMonths(today, months), 1), to: today });
  const years = Array.from({ length: PAST_YEARS }, (_, i) => today.getFullYear() - 1 - i);
  return [
    [
      { label: "Last month", span: { from: startOfMonth(lastMonth), to: startOfDay(endOfMonth(lastMonth)) } },
      { label: "3 months", span: back(3) },
      { label: "6 months", span: back(6) },
      { label: "12 months", span: back(12) },
    ],
    years.map((y) => ({ label: `${y}`, span: { from: new Date(y, 0, 1), to: new Date(y, 11, 31) } })),
  ];
}

const WIDE = "(min-width: 640px)";

/** Two months side by side only where there is room for them. The calendar only ever renders in the browser. */
function useWideCalendar() {
  const [wide, setWide] = React.useState(() => window.matchMedia(WIDE).matches);
  React.useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * Picks a range: one tap for a common one, or a first and a last day. Nothing
 * is reported until both days are in, and a tap after that starts a new range.
 * The two days can be picked in either order.
 */
export function RangeCalendar({
  value,
  onSelect,
  footer,
}: {
  value?: DaySpan;
  onSelect: (span: DaySpan) => void;
  /** Shown beside the hint, e.g. a button that clears the range. */
  footer?: React.ReactNode;
}) {
  const wide = useWideCalendar();
  const today = React.useMemo(startOfToday, []);
  const quick = React.useMemo(() => quickSpans(today), [today]);
  /** The first day, while the last one is still to come. */
  const [first, setFirst] = React.useState<Date | null>(null);

  const pick = (day: Date) => {
    const picked = startOfDay(day);
    if (!first) {
      setFirst(picked);
      return;
    }
    setFirst(null);
    onSelect(picked < first ? { from: picked, to: first } : { from: first, to: picked });
  };

  return (
    <div className="w-min min-w-[256px]">
      <div role="group" aria-label="Common ranges" className="space-y-1.5 px-3 pt-3">
        {quick.map((row, i) => (
          <div key={i} className="flex flex-wrap gap-1.5">
            {row.map(({ label, span }) => {
              const active = !first && !!value && isSameDay(value.from, span.from) && isSameDay(value.to, span.to);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFirst(null);
                    onSelect(span);
                  }}
                  className={cn(
                    "tabular h-8 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <Calendar
        mode="range"
        numberOfMonths={wide ? 2 : 1}
        // Ranges mostly look back, so the current month sits on the right.
        defaultMonth={value?.from ?? (wide ? subMonths(today, 1) : today)}
        toYear={Math.max(today.getFullYear() + 1, value?.to.getFullYear() ?? 0)}
        selected={first ? { from: first, to: undefined } : value}
        onDayClick={(day, modifiers) => {
          if (!modifiers.disabled) pick(day);
        }}
      />
      <div className="flex min-h-11 items-center justify-between gap-3 border-t px-4 py-1.5">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {first ? "Now pick the last day" : value ? spanLabel(value) : "Pick the first day"}
        </p>
        {footer}
      </div>
    </div>
  );
}
