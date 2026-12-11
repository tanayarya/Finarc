"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { monotonePath, round } from "./geometry";

export interface RacePoint {
  key: string;
  /** Short x label, e.g. "Dec 4". */
  label: string;
  /** Running total of the first series (e.g. money in). */
  a: number;
  /** Running total of the second series (e.g. money out). */
  b: number;
}

/**
 * Two running totals racing across a period. The gap between them is shaded
 * (green while the first leads, red while the second does), so the space
 * between the lines reads as what was kept or overspent. Scrub with the
 * pointer or the arrow keys; the parent owns the readout.
 */
export function RaceLines({
  points,
  height = 200,
  colorA = "hsl(var(--positive-fill))",
  colorB = "hsl(var(--negative-fill))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: RacePoint[];
  height?: number;
  colorA?: string;
  colorB?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (point: RacePoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;

  const max = Math.max(1, ...points.map((p) => Math.max(p.a, p.b)));
  const padTop = 14;
  const padBottom = 4;
  const plot = height - padTop - padBottom;
  const x = (i: number) => (n <= 1 ? size.width / 2 : (i / (n - 1)) * size.width);
  const y = (v: number) => padTop + (1 - v / max) * plot;

  const ca = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.a)) }));
  const cb = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.b)) }));
  const lineA = n > 1 ? monotonePath(ca) : "";
  const lineB = n > 1 ? monotonePath(cb) : "";
  // Band between the lines: along A, then back along B.
  const reversedB = n > 1 ? monotonePath([...cb].reverse()) : "";
  const band = lineA && reversedB ? `${lineA} L${reversedB.slice(1)} Z` : "";
  // Clip the band per series so each colour only shows where it leads.
  const belowA = lineA ? `${lineA} L ${ca[n - 1].x} ${height} L ${ca[0].x} ${height} Z` : "";
  const belowB = lineB ? `${lineB} L ${cb[n - 1].x} ${height} L ${cb[0].x} ${height} Z` : "";

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const t = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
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

  const active = activeIndex != null && ca[activeIndex] ? activeIndex : null;
  const draw = { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div className="w-full">
      <div
        ref={ref}
        className="relative w-full touch-pan-y rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each point.`}
        onKeyDown={onKeyDown}
        onPointerMove={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerDown={(e) => onActiveChange(indexFromPointer(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onPointerLeave={() => onActiveChange(null)}
        onBlur={() => onActiveChange(null)}
      >
        <span className="tabular pointer-events-none absolute left-0 top-0 text-[10px] text-muted-foreground">
          {formatAxis(max)}
        </span>

        {size.width > 0 && n > 0 ? (
          <svg width={size.width} height={height} className="overflow-visible" aria-hidden>
            <defs>
              {/* Where A leads, the band lies under A's line; where B leads, under B's. */}
              <clipPath id={`${id}-a`}>
                <path d={belowA} />
              </clipPath>
              <clipPath id={`${id}-b`}>
                <path d={belowB} />
              </clipPath>
            </defs>
            {[0, 0.5, 1].map((t) => (
              <line
                key={t}
                x1={0}
                x2={size.width}
                y1={padTop + t * plot}
                y2={padTop + t * plot}
                stroke="hsl(var(--border))"
                strokeDasharray={t === 1 ? undefined : "3 4"}
              />
            ))}

            {band ? (
              <motion.g
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: delay + 0.55 }}
              >
                <path d={band} fill={colorA} opacity={0.16} clipPath={`url(#${id}-a)`} />
                <path d={band} fill={colorB} opacity={0.16} clipPath={`url(#${id}-b)`} />
              </motion.g>
            ) : null}

            {lineB ? (
              <motion.path
                d={lineB}
                fill="none"
                stroke={colorB}
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ ...draw, delay: delay + 0.1 }}
              />
            ) : null}
            {lineA ? (
              <motion.path
                d={lineA}
                fill="none"
                stroke={colorA}
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduce ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ ...draw, delay }}
              />
            ) : null}

            {active != null ? (
              <g>
                <line
                  x1={ca[active].x}
                  x2={ca[active].x}
                  y1={0}
                  y2={height}
                  stroke="hsl(var(--foreground) / 0.35)"
                  strokeWidth={1}
                />
                <circle
                  cx={cb[active].x}
                  cy={cb[active].y}
                  r={4}
                  fill="hsl(var(--card))"
                  stroke={colorB}
                  strokeWidth={2.25}
                />
                <circle
                  cx={ca[active].x}
                  cy={ca[active].y}
                  r={4}
                  fill="hsl(var(--card))"
                  stroke={colorA}
                  strokeWidth={2.25}
                />
              </g>
            ) : n > 0 ? (
              <g>
                <circle cx={cb[n - 1].x} cy={cb[n - 1].y} r={3.5} fill={colorB} />
                <circle cx={ca[n - 1].x} cy={ca[n - 1].y} r={3.5} fill={colorA} />
              </g>
            ) : null}
          </svg>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {active != null ? describe(points[active]) : ""}
        </span>
      </div>
      {n > 0 ? (
        <div className="mt-2 flex justify-between text-[10px] text-muted-foreground" aria-hidden>
          <span>{points[0].label}</span>
          {n > 2 ? <span>{points[Math.floor((n - 1) / 2)].label}</span> : null}
          <span>{points[n - 1].label}</span>
        </div>
      ) : null}
    </div>
  );
}
