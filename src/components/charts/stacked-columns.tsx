"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface StackedColumn {
  key: string;
  label: string;
  segments: Array<{ key: string; value: number; color: string }>;
  /** Read out for screen readers and keyboard users. */
  description: string;
}

/**
 * Columns made of stacked parts on a shared scale, with an optional dashed
 * average line. Each column is focusable (roving tabindex, arrow keys); hover
 * or focus reports the active key so the parent can show a readout.
 */
export function StackedColumns({
  columns,
  height = 170,
  average,
  averageLabel,
  activeKey,
  onActiveChange,
  delay = 0,
  label,
}: {
  columns: StackedColumn[];
  /** Pixels, or any CSS length. */
  height?: number | string;
  /** Draws a dashed line at this value. */
  average?: number;
  averageLabel?: string;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const totals = columns.map((c) => c.segments.reduce((s, seg) => s + Math.max(0, seg.value), 0));
  const max = Math.max(0, ...totals, average ?? 0) * 1.06;
  const last = columns.length - 1;
  const [focusIndex, setFocusIndex] = React.useState(Math.max(0, last));

  const move = (from: number, to: number) => {
    const next = Math.max(0, Math.min(last, to));
    if (next === from) return;
    setFocusIndex(next);
    refs.current[next]?.focus();
  };

  return (
    <div role="group" aria-label={label} className="w-full" onPointerLeave={() => onActiveChange?.(null)}>
      <div className="relative flex items-end gap-1 sm:gap-1.5" style={{ height }}>
        {average != null && max > 0 && average > 0 ? (
          <div
            className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-foreground/40"
            style={{ bottom: `${(average / max) * 100}%` }}
            aria-hidden
          >
            {averageLabel ? (
              <span className="tabular absolute bottom-0.5 right-0 z-10 rounded-full bg-card/85 px-1.5 py-px text-[10px] font-medium text-muted-foreground">
                {averageLabel}
              </span>
            ) : null}
          </div>
        ) : null}
        {columns.map((col, i) => {
          const total = totals[i];
          const share = max > 0 ? total / max : 0;
          const isActive = activeKey === col.key;
          const dimmed = activeKey != null && !isActive;
          return (
            <button
              key={col.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              tabIndex={i === focusIndex ? 0 : -1}
              aria-label={col.description}
              onPointerEnter={() => onActiveChange?.(col.key)}
              onFocus={() => {
                setFocusIndex(i);
                onActiveChange?.(col.key);
              }}
              onBlur={() => onActiveChange?.(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  move(i, i + 1);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  move(i, i - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  move(i, 0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  move(i, last);
                }
              }}
              className="group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="absolute inset-0 rounded-lg bg-muted/60 opacity-0 transition-opacity group-hover:opacity-100" />
              <motion.span
                className="relative flex w-full flex-col-reverse overflow-hidden rounded-lg"
                initial={reduce ? false : { height: 0 }}
                animate={{ height: `${total > 0 ? Math.max(3, share * 100) : 0}%`, opacity: dimmed ? 0.35 : 1 }}
                transition={{
                  height: { type: "spring", stiffness: 160, damping: 26, delay: delay + i * 0.035 },
                  opacity: { duration: 0.2 },
                }}
              >
                {col.segments
                  .filter((seg) => seg.value > 0)
                  .map((seg, j) => (
                    <span
                      key={seg.key}
                      className={cn("block w-full", j > 0 && "border-b-2 border-card")}
                      style={{ height: `${(seg.value / (total || 1)) * 100}%`, background: seg.color }}
                    />
                  ))}
              </motion.span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1 sm:gap-1.5" aria-hidden>
        {columns.map((col, i) => (
          <span
            key={col.key}
            className={cn(
              "min-w-0 flex-1 truncate text-center text-[10.5px]",
              (activeKey ? activeKey === col.key : i === last)
                ? "font-semibold text-foreground"
                : "text-muted-foreground",
            )}
          >
            {col.label}
          </span>
        ))}
      </div>
    </div>
  );
}
