"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { clamp } from "./geometry";

/**
 * A bullet bar: how much of a limit is used, a marker for where an even pace
 * would be by now, and an over-limit run past the limit tick (drawn up to 2×).
 */
export function BulletBar({
  value,
  marker,
  color = "hsl(var(--brand))",
  overColor = "hsl(var(--negative-fill))",
  height = 8,
  delay = 0,
  className,
  label,
}: {
  /** Share of the limit used; 1 = the limit. */
  value: number;
  /** Where an even pace would be now, 0..1. Omit to hide the marker. */
  marker?: number;
  color?: string;
  overColor?: string;
  height?: number;
  delay?: number;
  className?: string;
  label: string;
}) {
  const reduce = useReducedMotion();
  const used = Math.max(0, Number.isFinite(value) ? value : 0);
  const scale = clamp(used, 1, 2);
  const limitPct = 100 / scale;
  const basePct = (Math.min(used, 1) / scale) * 100;
  const overPct = used > 1 ? ((Math.min(used, scale) - 1) / scale) * 100 : 0;
  const markPct = marker == null ? null : (clamp(marker, 0, 1) / scale) * 100;
  const spring = { type: "spring" as const, stiffness: 140, damping: 24, delay };

  return (
    <div
      className={cn("relative w-full", className)}
      style={{ height }}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(used * 100)}
    >
      <div className="absolute inset-0 overflow-hidden rounded-full bg-muted">
        <motion.div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ backgroundColor: color }}
          initial={{ width: reduce ? `${basePct}%` : "0%" }}
          animate={{ width: `${basePct}%` }}
          transition={spring}
        />
        {overPct > 0 ? (
          <motion.div
            className="stripes absolute inset-y-0 rounded-r-full"
            style={{ left: `${limitPct}%`, backgroundColor: overColor }}
            initial={{ width: reduce ? `${overPct}%` : "0%" }}
            animate={{ width: `${overPct}%` }}
            transition={{ ...spring, delay: delay + 0.35 }}
          />
        ) : null}
      </div>
      {used > 1 ? (
        <span
          aria-hidden
          className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground/70"
          style={{ left: `${limitPct}%` }}
        />
      ) : null}
      {markPct != null ? (
        <motion.span
          aria-hidden
          className="absolute -top-1.5 -bottom-1.5 w-[3px] -translate-x-1/2 rounded-full bg-foreground ring-2 ring-card"
          style={{ left: `${markPct}%` }}
          initial={reduce ? false : { opacity: 0, scaleY: 0.2 }}
          animate={{ opacity: 1, scaleY: 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 40, delay: delay + 0.25 }}
        />
      ) : null}
    </div>
  );
}
