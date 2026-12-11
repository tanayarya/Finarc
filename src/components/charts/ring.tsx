"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { clamp } from "./geometry";

/** A circular progress ring that springs to its value. */
export function Ring({
  value,
  size = 64,
  stroke = 7,
  color = "hsl(var(--brand))",
  track = "hsl(var(--muted))",
  delay = 0,
  className,
  children,
  label,
}: {
  /** 0..1 */
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  delay?: number;
  className?: string;
  children?: React.ReactNode;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const progress = clamp(Number.isFinite(value) ? value : 0, 0, 1);
  return (
    <div
      className={className}
      style={{ width: size, height: size, position: "relative" }}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          initial={{ pathLength: reduce ? progress : 0 }}
          animate={{ pathLength: progress, opacity: progress <= 0.001 ? 0 : 1 }}
          transition={{ type: "spring", stiffness: 90, damping: 18, delay }}
        />
      </svg>
      {children ? <div className="absolute inset-0 grid place-items-center">{children}</div> : null}
    </div>
  );
}
