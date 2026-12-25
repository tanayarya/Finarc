"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { clamp, monotonePath, type Point } from "./geometry";

export interface FanSeries {
  key: string;
  label: string;
  color: string;
}

export interface FanPoint {
  key: string;
  label: string;
  /** Running total of each series since the first point. */
  values: Record<string, number>;
  total: number;
}

/**
 * One change opening up into its causes. Everything starts at a single point
 * and each cause widens as it adds up: gains stack above the line, losses hang
 * below it, and the bold line is where the two leave you.
 */
export function DriverFan({
  points,
  series,
  height = 250,
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: FanPoint[];
  /** Drawn from the line outwards. */
  series: FanSeries[];
  height?: number;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (point: FanPoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const width = size.width;
  const n = points.length;

  const layers = series.map((s, at) => ({
    ...s,
    up: points.map((p) => {
      const base = series.slice(0, at).reduce((sum, o) => sum + Math.max(0, p.values[o.key]), 0);
      return [base, base + Math.max(0, p.values[s.key])] as const;
    }),
    down: points.map((p) => {
      const base = series.slice(0, at).reduce((sum, o) => sum + Math.min(0, p.values[o.key]), 0);
      return [base, base + Math.min(0, p.values[s.key])] as const;
    }),
  }));
  const top = Math.max(1, ...layers.flatMap((l) => l.up.map((v) => v[1])), ...points.map((p) => p.total));
  const bottom = Math.min(0, ...layers.flatMap((l) => l.down.map((v) => v[1])), ...points.map((p) => p.total));
  const pad = (top - bottom) * 0.06;
  const lo = bottom - (bottom < 0 ? pad : 0);
  const hi = top + pad;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * width);
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo)) * (height - 12);

  const ribbon = (edges: ReadonlyArray<readonly [number, number]>) => {
    if (edges.every(([a, b]) => Math.abs(b - a) < 0.005)) return "";
    const outer: Point[] = edges.map((e, i) => ({ x: x(i), y: y(e[1]) }));
    const inner: Point[] = edges.map((e, i) => ({ x: x(i), y: y(e[0]) }));
    return `${monotonePath(outer)} ${monotonePath([...inner].reverse()).replace(/^M/, "L")} Z`;
  };

  const ticks = [lo + (hi - lo) * 0.33, lo + (hi - lo) * 0.66, lo + (hi - lo) * 0.95];
  const active = activeIndex !== null && points[activeIndex] ? activeIndex : null;
  const pick = (clientX: number, rect: DOMRect) =>
    clamp(Math.round(((clientX - rect.left) / rect.width) * (n - 1)), 0, n - 1);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = active ?? n - 1;
    const next =
      e.key === "ArrowRight"
        ? Math.min(n - 1, at + 1)
        : e.key === "ArrowLeft"
          ? Math.max(0, at - 1)
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? n - 1
              : null;
    if (next !== null) {
      e.preventDefault();
      onActiveChange(next);
    } else if (e.key === "Escape") onActiveChange(null);
  };
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(width / 56))));

  return (
    <div>
      <div
        ref={ref}
        className="relative w-full touch-pan-y rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each month.`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => onActiveChange(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerDown={(e) => onActiveChange(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerLeave={() => onActiveChange(null)}
        onBlur={() => onActiveChange(null)}
      >
        {width > 0 && n > 1 ? (
          <>
            <svg width={width} height={height} className="overflow-visible" aria-hidden>
              <defs>
                <clipPath id={`${id}-open`}>
                  <motion.rect
                    x={0}
                    y={-10}
                    height={height + 20}
                    initial={reduce ? false : { width: 0 }}
                    animate={{ width: width + 8 }}
                    transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay }}
                  />
                </clipPath>
              </defs>
              {ticks.map((t) => (
                <line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="2 4" />
              ))}
              <g clipPath={`url(#${id}-open)`}>
                {layers.map((l) => (
                  <g key={l.key} fill={l.color} fillOpacity={0.55} stroke="hsl(var(--card))" strokeWidth={2}>
                    <path d={ribbon(l.up)} />
                    <path d={ribbon(l.down)} />
                  </g>
                ))}
                <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="hsl(var(--foreground) / 0.4)" />
                <path
                  d={monotonePath(points.map((p, i) => ({ x: x(i), y: y(p.total) })))}
                  fill="none"
                  stroke="hsl(var(--foreground))"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              </g>
              <circle cx={0} cy={y(0)} r={4} fill="hsl(var(--foreground))" />
              {active !== null ? (
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={0}
                  y2={height}
                  stroke="hsl(var(--foreground) / 0.35)"
                />
              ) : null}
              <circle
                cx={x(active ?? n - 1)}
                cy={y(points[active ?? n - 1].total)}
                r={4.5}
                fill="hsl(var(--card))"
                stroke="hsl(var(--foreground))"
                strokeWidth={2.5}
              />
            </svg>
            {ticks.map((t) => (
              <span
                key={t}
                className="tabular pointer-events-none absolute left-0 -translate-y-full pb-0.5 text-[10px] text-muted-foreground"
                style={{ top: y(t) }}
                aria-hidden
              >
                {formatAxis(t)}
              </span>
            ))}
          </>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {active !== null ? describe(points[active]) : ""}
        </span>
      </div>
      <div className="relative mt-2 h-3.5 text-[10px] text-muted-foreground" aria-hidden>
        {width > 0
          ? points.map((p, i) =>
              (n - 1 - i) % every === 0 ? (
                <span
                  key={p.key}
                  className="absolute -translate-x-1/2 whitespace-nowrap"
                  style={{ left: clamp(x(i), 16, width - 16) }}
                >
                  {p.label}
                </span>
              ) : null,
            )
          : null}
      </div>
    </div>
  );
}
