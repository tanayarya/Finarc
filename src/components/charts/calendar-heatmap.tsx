"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface HeatDay {
  /** Calendar day as "YYYY-MM-DD" (already in the finance time zone). */
  key: string;
  value: number;
  /** Read out for screen readers and the hover label. */
  description: string;
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/** 0 for empty days, then four steps up to the busiest day. */
function level(value: number, max: number) {
  if (value <= 0 || max <= 0) return 0;
  const t = value / max;
  if (t > 0.75) return 4;
  if (t > 0.5) return 3;
  if (t > 0.25) return 2;
  return 1;
}

const LEVEL_OPACITY = [0, 0.28, 0.5, 0.74, 1];

function weekdayOf(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Days as a calendar. Up to six weeks draw as a month grid (weekday columns);
 * longer ranges become a compact year strip (week columns). Arrow keys move
 * between days; hover or focus reports the day.
 */
export function CalendarHeatmap({
  days,
  color = "hsl(var(--brand))",
  activeKey,
  onActiveChange,
  delay = 0,
  label,
}: {
  days: HeatDay[];
  color?: string;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const max = Math.max(0, ...days.map((d) => d.value));
  const compact = days.length > 42;
  const [focusIndex, setFocusIndex] = React.useState(() => Math.max(0, days.length - 1));
  const cellRefs = React.useRef<Array<HTMLDivElement | null>>([]);

  React.useEffect(() => {
    setFocusIndex((i) => Math.min(i, Math.max(0, days.length - 1)));
  }, [days.length]);

  // Monday-first weekday of the first day sets the leading blanks. Weekdays
  // come from the day key, so the viewer's own time zone never shifts them.
  const lead = days.length ? (weekdayOf(days[0].key) + 6) % 7 : 0;

  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(days.length - 1, index));
    setFocusIndex(next);
    cellRefs.current[next]?.focus();
    onActiveChange?.(days[next]?.key ?? null);
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const across = compact ? 7 : 1; // compact grid flows by column (one week per column)
    const down = compact ? 1 : 7;
    const map: Record<string, number> = {
      ArrowRight: across,
      ArrowLeft: -across,
      ArrowDown: down,
      ArrowUp: -down,
    };
    if (e.key in map) {
      e.preventDefault();
      moveTo(index + map[e.key]);
    } else if (e.key === "Home") {
      e.preventDefault();
      moveTo(0);
    } else if (e.key === "End") {
      e.preventDefault();
      moveTo(days.length - 1);
    } else if (e.key === "Escape") {
      onActiveChange?.(null);
    }
  };

  const cells = days.map((day, i) => {
    const lv = level(day.value, max);
    const active = activeKey === day.key;
    return (
      <motion.div
        key={day.key}
        ref={(el) => {
          cellRefs.current[i] = el;
        }}
        role="gridcell"
        tabIndex={i === focusIndex ? 0 : -1}
        aria-label={day.description}
        aria-selected={active}
        onPointerEnter={() => onActiveChange?.(day.key)}
        onFocus={() => {
          setFocusIndex(i);
          onActiveChange?.(day.key);
        }}
        onKeyDown={(e) => onKeyDown(e, i)}
        initial={reduce ? false : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: active ? 1.12 : 1 }}
        transition={{
          opacity: { duration: 0.2, delay: delay + Math.min(i, 60) * 0.008 },
          scale: { type: "spring", stiffness: 500, damping: 26, delay: active ? 0 : delay + Math.min(i, 60) * 0.008 },
        }}
        className={cn(
          "relative aspect-square cursor-default overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "rounded-[3px]" : "rounded-lg",
          active && "z-10 ring-2 ring-foreground/70",
        )}
      >
        <span aria-hidden className="absolute inset-0" style={{ background: color, opacity: LEVEL_OPACITY[lv] }} />
        {!compact ? (
          <span
            aria-hidden
            className={cn(
              "absolute inset-0 grid place-items-center text-[10px] font-medium",
              lv >= 3 ? "text-white" : "text-muted-foreground",
            )}
          >
            {Number(day.key.slice(8, 10))}
          </span>
        ) : null}
      </motion.div>
    );
  });

  return (
    <div onPointerLeave={() => onActiveChange?.(null)}>
      {compact ? (
        <div
          role="grid"
          aria-label={label}
          className="grid grid-flow-col grid-rows-7 gap-[3px]"
          style={{ gridAutoColumns: "minmax(0, 1fr)" }}
        >
          {Array.from({ length: lead }).map((_, i) => (
            <div key={`lead-${i}`} aria-hidden />
          ))}
          {cells}
        </div>
      ) : (
        <>
          <div className="mb-1.5 grid grid-cols-7 gap-1.5" aria-hidden>
            {WEEKDAYS.map((d, i) => (
              <span key={i} className="text-center text-[10px] font-medium text-muted-foreground">
                {d}
              </span>
            ))}
          </div>
          <div role="grid" aria-label={label} className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: lead }).map((_, i) => (
              <div key={`lead-${i}`} aria-hidden />
            ))}
            {cells}
          </div>
        </>
      )}
      <div className="mt-3 flex items-center justify-end gap-1.5 text-[10px] text-muted-foreground" aria-hidden>
        Less
        {LEVEL_OPACITY.map((opacity, i) => (
          <span key={i} className="relative h-2.5 w-2.5 overflow-hidden rounded-[3px] bg-muted">
            <span className="absolute inset-0" style={{ background: color, opacity }} />
          </span>
        ))}
        More
      </div>
    </div>
  );
}
