"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { distinctTicks, linePath, monotonePath, round } from "./geometry";

export interface BandPoint {
  key: string;
  /** Short x label, e.g. "Dec 4". */
  label: string;
  /** What it is worth. */
  value: number;
  /** What went in (the cost basis). */
  base: number;
}

/**
 * Worth against cost over time on a fitted scale. The gap between the two
 * lines is shaded green where the value is above cost and red where it is
 * below, so the band itself reads as the gain or loss. Scrub with the pointer
 * or the arrow keys; the parent owns the readout.
 */
export function ValueBand({
  points,
  height = 220,
  color = "hsl(var(--brand))",
  gainColor = "hsl(var(--positive-fill))",
  lossColor = "hsl(var(--negative-fill))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: BandPoint[];
  height?: number;
  color?: string;
  gainColor?: string;
  lossColor?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (point: BandPoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;

  const all = points.flatMap((p) => [p.value, p.base]);
  const rawMin = all.length ? Math.min(...all) : 0;
  const rawMax = all.length ? Math.max(...all) : 1;
  const spread = rawMax - rawMin;
  const pad = spread > 0 ? spread * 0.18 : Math.max(1, rawMax * 0.06);
  const lo = Math.max(0, rawMin - pad);
  const hi = rawMax + pad;
  const padTop = 8;
  const padBottom = 6;
  const plot = height - padTop - padBottom;
  const x = (i: number) => (n <= 1 ? size.width / 2 : (i / (n - 1)) * size.width);
  const y = (v: number) => padTop + (1 - (v - lo) / (hi - lo || 1)) * plot;

  const cv = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.value)) }));
  const cb = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.base)) }));
  const valueLine = n > 1 ? monotonePath(cv) : "";
  const baseLine = n > 1 ? monotonePath(cb) : "";
  // Band: along the value line, back along the cost line.
  const band =
    n > 1 ? `${valueLine} L${cb[n - 1].x},${cb[n - 1].y} ${linePath([...cb].reverse()).replace(/^M/, "L")} Z` : "";
  // Regions above and below the cost line, used to colour the band by sign.
  const above = n > 1 ? `${baseLine} L${size.width},0 L0,0 Z` : "";
  const below = n > 1 ? `${baseLine} L${size.width},${height} L0,${height} Z` : "";

  const ticks = [0.2, 0.5, 0.8].map((t) => lo + (hi - lo) * (1 - t));

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const i = Math.round(((clientX - rect.left) / rect.width) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex ?? n - 1;
    const step = e.shiftKey ? 7 : 1;
    const next =
      e.key === "ArrowRight"
        ? Math.min(n - 1, current + step)
        : e.key === "ArrowLeft"
          ? Math.max(0, current - step)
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
  const active = activeIndex != null && cv[activeIndex] ? activeIndex : null;
  const mid = Math.floor((n - 1) / 2);

  return (
    <div className="w-full">
      <div
        ref={ref}
        className="relative w-full touch-pan-y rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each day; hold Shift to move a week.`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerDown={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerLeave={() => onActiveChange(null)}
        onBlur={() => onActiveChange(null)}
      >
        {size.width > 0 ? (
          <>
            {distinctTicks(ticks, formatAxis).map((t) => (
              <span
                key={t}
                className="tabular pointer-events-none absolute left-0 -translate-y-full pb-0.5 text-[10px] text-muted-foreground"
                style={{ top: y(t) }}
                aria-hidden
              >
                {formatAxis(t)}
              </span>
            ))}
            <svg width={size.width} height={height} className="overflow-visible" aria-hidden>
              <defs>
                <clipPath id={`${id}-above`}>
                  <path d={above} />
                </clipPath>
                <clipPath id={`${id}-below`}>
                  <path d={below} />
                </clipPath>
              </defs>
              {ticks.map((t) => (
                <line
                  key={t}
                  x1={0}
                  x2={size.width}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="hsl(var(--border))"
                  strokeDasharray="2 4"
                />
              ))}

              {band ? (
                <motion.g
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.6, delay: delay + 0.45 }}
                >
                  <path d={band} fill={gainColor} fillOpacity={0.2} clipPath={`url(#${id}-above)`} />
                  <path d={band} fill={lossColor} fillOpacity={0.2} clipPath={`url(#${id}-below)`} />
                </motion.g>
              ) : null}

              {baseLine ? (
                <motion.path
                  d={baseLine}
                  fill="none"
                  stroke="hsl(var(--muted-foreground) / 0.8)"
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: delay + 0.2 }}
                />
              ) : null}
              {valueLine ? (
                <motion.path
                  d={valueLine}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay }}
                />
              ) : null}

              {active != null ? (
                <g>
                  <line x1={cv[active].x} x2={cv[active].x} y1={0} y2={height} stroke="hsl(var(--foreground) / 0.3)" />
                  <circle
                    cx={cb[active].x}
                    cy={cb[active].y}
                    r={3.5}
                    fill="hsl(var(--card))"
                    stroke="hsl(var(--muted-foreground))"
                    strokeWidth={2}
                  />
                  <circle
                    cx={cv[active].x}
                    cy={cv[active].y}
                    r={4.5}
                    fill="hsl(var(--card))"
                    stroke={color}
                    strokeWidth={2.5}
                  />
                </g>
              ) : n > 0 ? (
                <g>
                  {n === 1 ? <circle cx={cb[0].x} cy={cb[0].y} r={3.5} fill="hsl(var(--muted-foreground))" /> : null}
                  <circle cx={cv[n - 1].x} cy={cv[n - 1].y} r={8} fill={color} opacity={0.16} />
                  <circle cx={cv[n - 1].x} cy={cv[n - 1].y} r={4} fill={color} />
                </g>
              ) : null}
            </svg>
          </>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {active != null ? describe(points[active]) : ""}
        </span>
      </div>
      {n > 1 && size.width > 0 ? (
        <div className="relative mt-2 h-3.5 text-[10px] text-muted-foreground" aria-hidden>
          <span className="absolute left-0">{points[0].label}</span>
          {n > 4 ? (
            <span className="absolute -translate-x-1/2" style={{ left: x(mid) }}>
              {points[mid].label}
            </span>
          ) : null}
          <span className="absolute right-0">{points[n - 1].label}</span>
        </div>
      ) : null}
    </div>
  );
}
