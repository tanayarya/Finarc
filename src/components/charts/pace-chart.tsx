"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { linePath, monotonePath, round } from "./geometry";

export interface PacePoint {
  key: string;
  label: string;
  /** Cumulative spend at the end of this day. */
  value: number;
}

/**
 * Spending against a limit across a period: the cumulative line so far, a
 * dotted "even pace" diagonal from zero to the limit, the limit itself, and a
 * dashed projection from today to the period end at the current daily rate.
 * Scrub the elapsed days with the pointer or arrow keys.
 */
export function PaceChart({
  points,
  totalDays,
  limit,
  projected,
  endLabel,
  height = 210,
  color = "hsl(var(--brand))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  /** Elapsed days only (index 0 is the end of the first day of the period). */
  points: PacePoint[];
  totalDays: number;
  limit: number;
  /** Where the current rate lands by the last day. */
  projected: number;
  endLabel: string;
  height?: number;
  color?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (index: number) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const gradientId = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;
  const days = Math.max(2, totalDays);
  const last = n > 0 ? points[n - 1].value : 0;

  const max = Math.max(1, limit, projected, last) * 1.08;
  const padTop = 12;
  const padBottom = 4;
  const plot = height - padTop - padBottom;
  const x = (i: number) => (i / (days - 1)) * size.width;
  const y = (v: number) => padTop + (1 - v / max) * plot;

  const coords = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.value)) }));
  const line = coords.length > 1 ? monotonePath(coords) : "";
  const area = line
    ? `${line} L ${coords[n - 1].x} ${height - padBottom} L ${coords[0].x} ${height - padBottom} Z`
    : "";
  /** Even pace by the end of day i (index 0 is the end of the first day). */
  const evenAt = (i: number) => (limit * (i + 1)) / days;
  const ideal = linePath([
    { x: 0, y: round(y(evenAt(0))) },
    { x: round(x(days - 1)), y: round(y(limit)) },
  ]);
  const projection =
    n > 0 && n < days ? linePath([coords[n - 1], { x: round(x(days - 1)), y: round(y(projected)) }]) : "";
  const over = projected > limit;

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const i = Math.round(((clientX - rect.left) / rect.width) * (days - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex ?? n - 1;
    const next =
      e.key === "ArrowRight"
        ? Math.min(n - 1, current + 1)
        : e.key === "ArrowLeft"
          ? Math.max(0, current - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : null;
    if (next !== null) {
      e.preventDefault();
      onActiveChange(next);
    } else if (e.key === "Escape") {
      onActiveChange(null);
    }
  };
  const active = activeIndex != null && coords[activeIndex] ? activeIndex : null;

  return (
    <div className="w-full">
      <div
        ref={ref}
        className="relative w-full touch-pan-y rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each day.`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerDown={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerLeave={() => onActiveChange(null)}
        onBlur={() => onActiveChange(null)}
      >
        {size.width > 0 ? (
          <>
            <span
              className="tabular pointer-events-none absolute right-0 -translate-y-full pb-0.5 text-[10px] font-medium text-muted-foreground"
              style={{ top: y(limit) }}
            >
              Limit {formatAxis(limit)}
            </span>
            <svg width={size.width} height={height} className="overflow-visible" aria-hidden>
              <defs>
                <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.24} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <line
                x1={0}
                x2={size.width}
                y1={height - padBottom}
                y2={height - padBottom}
                stroke="hsl(var(--border))"
              />
              {/* Limit */}
              <line
                x1={0}
                x2={size.width}
                y1={y(limit)}
                y2={y(limit)}
                stroke="hsl(var(--foreground) / 0.45)"
                strokeWidth={1.25}
                strokeDasharray="6 4"
              />
              {/* Even pace */}
              <path
                d={ideal}
                fill="none"
                stroke="hsl(var(--muted-foreground) / 0.55)"
                strokeWidth={1.25}
                strokeDasharray="2 4"
              />

              {area ? (
                <motion.path
                  d={area}
                  fill={`url(#${gradientId})`}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: delay + 0.3 }}
                />
              ) : null}
              {line ? (
                <motion.path
                  d={line}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay }}
                />
              ) : null}
              {projection ? (
                <motion.path
                  d={projection}
                  fill="none"
                  stroke={over ? "hsl(var(--negative-fill))" : color}
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  strokeLinecap="round"
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 0.85 }}
                  transition={{ duration: 0.4, delay: delay + 0.85 }}
                />
              ) : null}

              {active != null ? (
                <g>
                  <line
                    x1={coords[active].x}
                    x2={coords[active].x}
                    y1={0}
                    y2={height}
                    stroke="hsl(var(--foreground) / 0.35)"
                  />
                  {/* Where even pace would be on that day */}
                  <circle cx={coords[active].x} cy={y(evenAt(active))} r={3} fill="hsl(var(--muted-foreground))" />
                  <circle
                    cx={coords[active].x}
                    cy={coords[active].y}
                    r={4}
                    fill="hsl(var(--card))"
                    stroke={color}
                    strokeWidth={2.25}
                  />
                </g>
              ) : n > 0 ? (
                <g>
                  <circle cx={coords[n - 1].x} cy={coords[n - 1].y} r={7} fill={color} opacity={0.18} />
                  <circle cx={coords[n - 1].x} cy={coords[n - 1].y} r={3.5} fill={color} />
                </g>
              ) : null}
            </svg>
          </>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {active != null ? describe(active) : ""}
        </span>
      </div>
      {n > 0 && size.width > 0 ? (
        <div className="relative mt-2 h-3.5 text-[10px] text-muted-foreground" aria-hidden>
          <span className="absolute left-0">{points[0].label}</span>
          {x(n - 1) > 48 && size.width - x(n - 1) > 48 ? (
            <span className="absolute -translate-x-1/2 font-medium text-foreground" style={{ left: x(n - 1) }}>
              Today
            </span>
          ) : null}
          <span className="absolute right-0">{endLabel}</span>
        </div>
      ) : null}
    </div>
  );
}
