"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { clamp } from "./geometry";

export interface RadialBar {
  key: string;
  label: string;
  /** 0..1 (values above 1 draw a full ring). */
  value: number;
  color: string;
}

/**
 * Concentric progress rings, outermost first. Hovering a ring (or setting
 * `activeKey` from a legend) dims the others.
 */
export function RadialBars({
  bars,
  size = 180,
  thickness = 10,
  gap = 5,
  activeKey,
  onActiveChange,
  delay = 0,
  label,
  children,
}: {
  bars: RadialBar[];
  size?: number;
  thickness?: number;
  gap?: number;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
  children?: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const c = size / 2;

  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden
        onPointerLeave={() => onActiveChange?.(null)}
      >
        {bars.map((bar, i) => {
          const r = c - thickness / 2 - i * (thickness + gap);
          if (r <= thickness / 2) return null;
          const value = clamp(Number.isFinite(bar.value) ? bar.value : 0, 0, 1);
          const dimmed = activeKey != null && activeKey !== bar.key;
          return (
            <g key={bar.key} onPointerEnter={() => onActiveChange?.(bar.key)} style={{ cursor: "default" }}>
              <circle cx={c} cy={c} r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth={thickness} />
              <motion.circle
                cx={c}
                cy={c}
                r={r}
                fill="none"
                stroke={bar.color}
                strokeWidth={thickness}
                strokeLinecap="round"
                initial={{ pathLength: reduce ? value : 0 }}
                animate={{ pathLength: value, opacity: value <= 0.001 ? 0 : dimmed ? 0.3 : 1 }}
                transition={{
                  pathLength: { type: "spring", stiffness: 70, damping: 18, delay: delay + i * 0.08 },
                  opacity: { duration: 0.2 },
                }}
              />
              {/* A wide invisible stroke makes thin rings easy to hover. */}
              <circle cx={c} cy={c} r={r} fill="none" stroke="transparent" strokeWidth={thickness + gap} />
            </g>
          );
        })}
      </svg>
      {children ? <div className="absolute inset-0 grid place-items-center text-center">{children}</div> : null}
    </div>
  );
}
