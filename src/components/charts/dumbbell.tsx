"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface DumbbellRow {
  key: string;
  label: string;
  sublabel?: string;
  previous: number;
  current: number;
  /** Formatted current value shown at the end of the row. */
  display: string;
  /** Formatted change, shown under the value. */
  change?: string;
  /** True when the move is good news, false when bad, null when flat. */
  better: boolean | null;
}

/**
 * Before and after on one track: a hollow dot for the earlier period, a solid
 * dot for this one, joined by a bar coloured by whether the move is good. The
 * solid dot travels from the old value to the new one as the chart lands, so
 * the change itself is what animates.
 *
 * `scale="shared"` puts every row on one axis (to compare rows); `"row"` gives
 * each row its own, for metrics in different units.
 */
export function Dumbbell({
  rows,
  scale = "shared",
  delay = 0,
  className,
  label,
}: {
  rows: DumbbellRow[];
  scale?: "shared" | "row";
  delay?: number;
  className?: string;
  label: string;
}) {
  const reduce = useReducedMotion();
  const sharedLo = Math.min(0, ...rows.flatMap((r) => [r.previous, r.current]));
  const sharedHi = Math.max(0, ...rows.flatMap((r) => [r.previous, r.current]));

  return (
    <ul aria-label={label} className={cn("space-y-1", className)}>
      {rows.map((row, i) => {
        let lo = sharedLo;
        let hi = sharedHi;
        if (scale === "row") {
          lo = Math.min(0, row.previous, row.current);
          hi = Math.max(0, row.previous, row.current);
        }
        const span = hi - lo || 1;
        // Keep the dots off the very edges so they never clip.
        const at = (v: number) => 4 + ((v - lo) / span) * 92;
        const from = at(row.previous);
        const to = at(row.current);
        const left = Math.min(from, to);
        const width = Math.abs(to - from);
        const color =
          row.better == null
            ? "hsl(var(--muted-foreground))"
            : row.better
              ? "hsl(var(--positive-fill))"
              : "hsl(var(--negative-fill))";
        const spring = { type: "spring" as const, stiffness: 120, damping: 22, delay: delay + Math.min(i, 10) * 0.05 };

        return (
          <li
            key={row.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60 @md:grid-cols-[minmax(0,34%)_minmax(0,1fr)_auto]"
          >
            <div className="col-start-1 row-start-1 min-w-0">
              <p className="truncate text-[13px] font-medium leading-tight">{row.label}</p>
              {row.sublabel ? (
                <p className="truncate text-[11px] leading-tight text-muted-foreground">{row.sublabel}</p>
              ) : null}
            </div>

            <div
              aria-hidden
              className="relative col-span-2 row-start-2 h-3.5 @md:col-span-1 @md:col-start-2 @md:row-start-1"
            >
              <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-border" />
              <motion.span
                className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
                style={{ background: color, left: `${left}%` }}
                initial={reduce ? false : { width: "0%", opacity: 0.4 }}
                animate={{ width: `${width}%`, opacity: 0.55 }}
                transition={spring}
              />
              <span
                className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-muted-foreground/70 bg-card"
                style={{ left: `${from}%` }}
              />
              <motion.span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card"
                style={{ background: row.better == null ? "hsl(var(--foreground))" : color }}
                initial={reduce ? false : { left: `${from}%` }}
                animate={{ left: `${to}%` }}
                transition={spring}
              />
            </div>

            <div className="col-start-2 row-start-1 min-w-[72px] text-right @md:col-start-3">
              <p className="tabular text-[13px] font-semibold leading-tight">{row.display}</p>
              {row.change ? (
                <p
                  className={cn(
                    "tabular text-[11px] leading-tight",
                    row.better == null ? "text-muted-foreground" : row.better ? "text-positive" : "text-negative",
                  )}
                >
                  {row.change}
                </p>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
