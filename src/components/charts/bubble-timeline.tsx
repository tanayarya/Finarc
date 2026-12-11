"use client";

import * as React from "react";
import { addDays, differenceInCalendarDays, format, startOfDay, startOfMonth, addMonths } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

export interface TimelineEvent {
  key: string;
  date: Date;
  value: number;
  color: string;
  /** Read out for screen readers and keyboard users. */
  description: string;
}

const MIN_R = 4;
const MAX_R = 11;

/**
 * Upcoming events along a day axis: one bubble per event, sized by amount
 * (area-true), stacked when they share a day. Bubbles are buttons in time
 * order (roving tabindex, arrow keys); hover or focus reports the active key.
 */
export function BubbleTimeline({
  events,
  start,
  days,
  height = 150,
  activeKey,
  onActiveChange,
  delay = 0,
  label,
}: {
  events: TimelineEvent[];
  start: Date;
  days: number;
  height?: number;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const [focusIndex, setFocusIndex] = React.useState(0);
  const day0 = startOfDay(start);
  const baseline = height - 22;
  const max = Math.max(1, ...events.map((e) => e.value));
  const inset = MAX_R + 2;
  const xFor = (dayIndex: number) => inset + (dayIndex / Math.max(1, days - 1)) * Math.max(0, size.width - inset * 2);

  // Lay bubbles out: same-day events stack upward, largest at the bottom.
  const placed = React.useMemo(() => {
    const byDay = new Map<number, TimelineEvent[]>();
    for (const e of events) {
      const d = differenceInCalendarDays(e.date, day0);
      if (d < 0 || d >= days) continue;
      byDay.set(d, [...(byDay.get(d) ?? []), e]);
    }
    const out: Array<TimelineEvent & { day: number; r: number; lift: number }> = [];
    for (const [day, list] of byDay) {
      let lift = 0;
      for (const e of [...list].sort((a, b) => b.value - a.value)) {
        const r = MIN_R + (MAX_R - MIN_R) * Math.sqrt(e.value / max);
        out.push({ ...e, day, r, lift: lift + r });
        lift += r * 2 + 2;
      }
    }
    return out.sort((a, b) => a.day - b.day || a.lift - b.lift);
  }, [events, day0.getTime(), days, max]); // eslint-disable-line react-hooks/exhaustive-deps

  const months: Array<{ x: number; label: string }> = [];
  for (let m = startOfMonth(addMonths(day0, 1)); differenceInCalendarDays(m, day0) < days; m = addMonths(m, 1)) {
    months.push({ x: xFor(differenceInCalendarDays(m, day0)), label: format(m, "MMM") });
  }

  const move = (from: number, to: number) => {
    const next = Math.max(0, Math.min(placed.length - 1, to));
    if (next === from) return;
    setFocusIndex(next);
    refs.current[next]?.focus();
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className="relative w-full"
      style={{ height }}
      onPointerLeave={() => onActiveChange?.(null)}
    >
      {size.width > 0 ? (
        <>
          <svg width={size.width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
            <line x1={0} x2={size.width} y1={baseline} y2={baseline} stroke="hsl(var(--border))" />
            {/* Weekly ticks */}
            {Array.from({ length: Math.floor(days / 7) + 1 }).map((_, w) => (
              <line
                key={w}
                x1={xFor(w * 7)}
                x2={xFor(w * 7)}
                y1={baseline}
                y2={baseline + 4}
                stroke="hsl(var(--border))"
              />
            ))}
            {months.map((m) => (
              <line
                key={m.label}
                x1={m.x}
                x2={m.x}
                y1={8}
                y2={baseline}
                stroke="hsl(var(--border))"
                strokeDasharray="3 4"
              />
            ))}
            {/* Today */}
            <circle cx={xFor(0)} cy={baseline} r={3} fill="hsl(var(--brand))" />
          </svg>

          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-4 text-[10px] text-muted-foreground"
            aria-hidden
          >
            <span className="absolute font-medium text-brand" style={{ left: xFor(0) - 4 }}>
              Today
            </span>
            {/* Skip a month label that would collide with the end date. */}
            {months
              .filter((m) => size.width - m.x > 52)
              .map((m) => (
                <span key={m.label} className="absolute -translate-x-1/2" style={{ left: m.x }}>
                  {m.label}
                </span>
              ))}
            <span className="absolute right-0">{format(addDays(day0, days - 1), "MMM d")}</span>
          </div>

          {placed.map((e, i) => {
            const isActive = activeKey === e.key;
            const dimmed = activeKey != null && !isActive;
            return (
              <motion.span
                key={e.key}
                className="absolute"
                style={{
                  width: e.r * 2,
                  height: e.r * 2,
                  left: xFor(e.day) - e.r,
                  top: baseline - 2 - e.lift - e.r,
                }}
                initial={reduce ? false : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 420, damping: 22, delay: delay + Math.min(i, 30) * 0.015 }}
              >
                <button
                  ref={(el) => {
                    refs.current[i] = el;
                  }}
                  type="button"
                  tabIndex={i === focusIndex ? 0 : -1}
                  aria-label={e.description}
                  onPointerEnter={() => onActiveChange?.(e.key)}
                  onFocus={() => {
                    setFocusIndex(i);
                    onActiveChange?.(e.key);
                  }}
                  onBlur={() => onActiveChange?.(null)}
                  onKeyDown={(ev) => {
                    if (ev.key === "ArrowRight" || ev.key === "ArrowUp") {
                      ev.preventDefault();
                      move(i, i + 1);
                    } else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") {
                      ev.preventDefault();
                      move(i, i - 1);
                    } else if (ev.key === "Home") {
                      ev.preventDefault();
                      move(i, 0);
                    } else if (ev.key === "End") {
                      ev.preventDefault();
                      move(i, placed.length - 1);
                    }
                  }}
                  className={cn(
                    "block h-full w-full rounded-full outline-none ring-2 ring-card transition-[transform,opacity] duration-200 focus-visible:ring-ring",
                    isActive ? "scale-125 opacity-100" : dimmed ? "opacity-30" : "opacity-90",
                  )}
                  style={{ background: e.color }}
                />
              </motion.span>
            );
          })}
        </>
      ) : null}
    </div>
  );
}
