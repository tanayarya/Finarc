"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { arcPath } from "./geometry";

/** A semicircle gauge with quarter ticks that sweeps to `value` (0..1). An
 * optional `marker` (0..1) draws a target tick, e.g. a recommended limit. */
export function HalfGauge({
  value,
  color,
  delay = 0,
  marker,
}: {
  value: number;
  color: string;
  delay?: number;
  marker?: number;
}) {
  const reduce = useReducedMotion();
  const r = 90;
  const stroke = 14;
  const cx = 100;
  const cy = 100;
  return (
    <svg viewBox="0 0 200 108" className="block w-full overflow-visible" aria-hidden>
      <path
        d={arcPath(cx, cy, r, 180, 360)}
        fill="none"
        stroke="hsl(var(--muted))"
        strokeWidth={stroke}
        strokeLinecap="round"
      />
      {/* Quarter ticks */}
      {[0.25, 0.5, 0.75].map((t) => {
        const angle = 180 + t * 180;
        const rad = (angle * Math.PI) / 180;
        return (
          <line
            key={t}
            x1={cx + (r - stroke / 2 - 6) * Math.cos(rad)}
            y1={cy + (r - stroke / 2 - 6) * Math.sin(rad)}
            x2={cx + (r - stroke / 2 - 2) * Math.cos(rad)}
            y2={cy + (r - stroke / 2 - 2) * Math.sin(rad)}
            stroke="hsl(var(--border))"
            strokeWidth={2}
            strokeLinecap="round"
          />
        );
      })}
      {marker !== undefined ? (
        <line
          x1={cx + (r - stroke / 2 - 3) * Math.cos(((180 + marker * 180) * Math.PI) / 180)}
          y1={cy + (r - stroke / 2 - 3) * Math.sin(((180 + marker * 180) * Math.PI) / 180)}
          x2={cx + (r + stroke / 2 + 3) * Math.cos(((180 + marker * 180) * Math.PI) / 180)}
          y2={cy + (r + stroke / 2 + 3) * Math.sin(((180 + marker * 180) * Math.PI) / 180)}
          stroke="hsl(var(--foreground) / 0.55)"
          strokeWidth={2}
          strokeLinecap="round"
        />
      ) : null}
      <motion.path
        d={arcPath(cx, cy, r, 180, 360)}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        initial={{ pathLength: reduce ? value : 0 }}
        // At nothing the rounded ends would still leave dots, so the arc is hidden.
        animate={{ pathLength: Math.max(Math.min(1, value), 0.001), opacity: value > 0.001 ? 1 : 0 }}
        transition={{ type: "spring", stiffness: 60, damping: 16, delay }}
      />
    </svg>
  );
}
