"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { clamp } from "./geometry";

/** A horizontal fill bar. Over 100% shows a bright cap past a target tick. */
export function Meter({
  value,
  color = "hsl(var(--brand))",
  className,
  delay = 0,
  height = 6,
  striped = false,
  label,
}: {
  /** 0..1 (values above 1 clamp to a full bar). */
  value: number;
  color?: string;
  className?: string;
  delay?: number;
  height?: number;
  striped?: boolean;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const pct = clamp(Number.isFinite(value) ? value : 0, 0, 1) * 100;
  return (
    <div
      className={cn("relative w-full overflow-hidden rounded-full bg-muted", className)}
      style={{ height }}
      role={label ? "meter" : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(pct) : undefined}
    >
      <motion.div
        className={cn("absolute inset-y-0 left-0 rounded-full", striped && "stripes")}
        style={{ backgroundColor: color }}
        initial={{ width: reduce ? `${pct}%` : "0%" }}
        animate={{ width: `${pct}%` }}
        transition={{ type: "spring", stiffness: 120, damping: 20, delay }}
      />
    </div>
  );
}
