"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface DivergingItem {
  key: string;
  label: string;
  sublabel?: string;
  value: number;
  /** The value as text, shown at the end of the row. */
  display: React.ReactNode;
}

/**
 * Gains grow right and losses grow left from a shared zero line. The zero line
 * sits where the scale needs it: at the left edge when nothing is negative.
 */
export function DivergingBars({
  items,
  positiveColor = "hsl(var(--positive-fill))",
  negativeColor = "hsl(var(--negative-fill))",
  delay = 0,
  domain,
  className,
  label,
}: {
  items: DivergingItem[];
  /** Share one scale across several lists: the largest gain and loss to fit. */
  domain?: { gain: number; loss: number };
  positiveColor?: string;
  negativeColor?: string;
  delay?: number;
  className?: string;
  label: string;
}) {
  const reduce = useReducedMotion();
  const maxPos = domain?.gain ?? Math.max(0, ...items.map((i) => i.value));
  const maxNeg = domain?.loss ?? Math.max(0, ...items.map((i) => -i.value));
  const span = maxPos + maxNeg || 1;
  const zero = (maxNeg / span) * 100;

  return (
    <ul aria-label={label} className={cn("space-y-1", className)}>
      {items.map((item, i) => {
        const width = (Math.abs(item.value) / span) * 100;
        const positive = item.value >= 0;
        return (
          <li
            key={item.key}
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/60 @md:grid-cols-[minmax(0,38%)_minmax(0,1fr)_auto]"
          >
            {/* Narrow cards put the bar on its own line under the name. */}
            <div className="col-start-1 row-start-1 min-w-0">
              <p className="truncate text-[13px] font-medium leading-tight">{item.label}</p>
              {item.sublabel ? (
                <p className="truncate text-[11px] leading-tight text-muted-foreground">{item.sublabel}</p>
              ) : null}
            </div>
            <div
              className="relative col-span-2 row-start-2 h-2.5 @md:col-span-1 @md:col-start-2 @md:row-start-1"
              aria-hidden
            >
              <span className="absolute inset-y-0 w-px bg-border" style={{ left: `${zero}%` }} />
              <motion.span
                className="absolute inset-y-0 rounded-full"
                style={{
                  backgroundColor: positive ? positiveColor : negativeColor,
                  left: positive ? `${zero}%` : undefined,
                  right: positive ? undefined : `${100 - zero}%`,
                }}
                initial={{ width: reduce ? `${width}%` : "0%" }}
                animate={{ width: `${Math.max(width, item.value === 0 ? 0 : 1.5)}%` }}
                transition={{ type: "spring", stiffness: 150, damping: 26, delay: delay + Math.min(i, 12) * 0.035 }}
              />
            </div>
            <div
              className={cn(
                "tabular col-start-2 row-start-1 min-w-[64px] text-right text-[13px] font-semibold @md:col-start-3",
                positive ? "text-positive" : "text-negative",
              )}
            >
              {item.display}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
