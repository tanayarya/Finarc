"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { monotonePath, round } from "./geometry";

export interface ThresholdPoint {
  key: string;
  /** Short x label, e.g. "Dec 4". */
  label: string;
  value: number;
  /** Draws a small marker on this point (e.g. a statement date). */
  marked?: boolean;
}

/**
 * A scrubbable area line with a guide value. The part under the guide is drawn
 * in the calm colour, anything over it in the warning colour, so a glance shows
 * when the line crossed it. The parent owns the readout via `activeIndex`.
 */
export function ThresholdArea({
  points,
  threshold,
  thresholdLabel,
  height = 200,
  below = "hsl(var(--positive-fill))",
  above = "hsl(var(--caution-fill))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: ThresholdPoint[];
  threshold: number;
  thresholdLabel: string;
  height?: number;
  below?: string;
  above?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (point: ThresholdPoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;

  const peak = Math.max(0, ...points.map((p) => p.value));
  // Always keep the guide in view, with a little headroom over the highest point.
  const top = Math.max(threshold * 1.25, peak * 1.12, 0.0001);
  const padTop = 12;
  const padBottom = 6;
  const plot = height - padTop - padBottom;
  const x = (i: number) => (n <= 1 ? size.width / 2 : (i / (n - 1)) * size.width);
  const y = (v: number) => padTop + ((top - Math.max(0, v)) / top) * plot;
  const yGuide = round(y(threshold));
  const base = height - padBottom;

  const coords = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.value)) }));
  const line = coords.length > 1 ? monotonePath(coords) : "";
  const area = line ? `${line} L ${coords[coords.length - 1].x} ${base} L ${coords[0].x} ${base} Z` : "";
  const active = activeIndex != null ? coords[activeIndex] : null;
  const activeColor = activeIndex != null && points[activeIndex]?.value > threshold ? above : below;

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const t = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex ?? n - 1;
    const step = e.shiftKey ? 7 : 1;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onActiveChange(Math.min(n - 1, current + step));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onActiveChange(Math.max(0, current - step));
    } else if (e.key === "Home") {
      e.preventDefault();
      onActiveChange(0);
    } else if (e.key === "End") {
      e.preventDefault();
      onActiveChange(n - 1);
    } else if (e.key === "Escape") {
      onActiveChange(null);
    }
  };

  const draw = { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const, delay };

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
        <span className="pointer-events-none absolute left-0 top-0 text-[10px] text-muted-foreground tabular">
          {formatAxis(top)}
        </span>
        <span className="pointer-events-none absolute bottom-1 left-0 text-[10px] text-muted-foreground tabular">
          {formatAxis(0)}
        </span>

        {size.width > 0 && n > 0 ? (
          <svg width={size.width} height={height} className="overflow-visible" aria-hidden>
            <defs>
              <clipPath id={`${id}-lo`}>
                <rect x={-8} y={yGuide} width={size.width + 16} height={height - yGuide + 8} />
              </clipPath>
              <clipPath id={`${id}-hi`}>
                <rect x={-8} y={-8} width={size.width + 16} height={yGuide + 8} />
              </clipPath>
              <linearGradient id={`${id}-glo`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={below} stopOpacity={0.24} />
                <stop offset="100%" stopColor={below} stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id={`${id}-ghi`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={above} stopOpacity={0.32} />
                <stop offset="100%" stopColor={above} stopOpacity={0.08} />
              </linearGradient>
            </defs>

            <line x1={0} x2={size.width} y1={base} y2={base} stroke="hsl(var(--border))" />

            {area ? (
              <motion.g
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.6, delay: delay + 0.3 }}
              >
                <path d={area} fill={`url(#${id}-glo)`} clipPath={`url(#${id}-lo)`} />
                <path d={area} fill={`url(#${id}-ghi)`} clipPath={`url(#${id}-hi)`} />
              </motion.g>
            ) : null}

            {/* The guide sits over the fill and under the line. */}
            <line
              x1={0}
              x2={size.width}
              y1={yGuide}
              y2={yGuide}
              stroke="hsl(var(--foreground) / 0.4)"
              strokeDasharray="4 4"
            />

            {line ? (
              <>
                <motion.path
                  d={line}
                  fill="none"
                  stroke={below}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  clipPath={`url(#${id}-lo)`}
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={draw}
                />
                <motion.path
                  d={line}
                  fill="none"
                  stroke={above}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  clipPath={`url(#${id}-hi)`}
                  initial={reduce ? false : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={draw}
                />
              </>
            ) : null}

            {points.map((p, i) =>
              p.marked ? (
                <g key={p.key}>
                  <line
                    x1={coords[i].x}
                    x2={coords[i].x}
                    y1={base - 5}
                    y2={base}
                    stroke="hsl(var(--muted-foreground))"
                    strokeWidth={1.5}
                  />
                  <circle
                    cx={coords[i].x}
                    cy={coords[i].y}
                    r={2.75}
                    fill="hsl(var(--card))"
                    stroke="hsl(var(--muted-foreground))"
                    strokeWidth={1.5}
                  />
                </g>
              ) : null,
            )}

            {active ? (
              <g>
                <line
                  x1={active.x}
                  x2={active.x}
                  y1={0}
                  y2={height}
                  stroke="hsl(var(--foreground) / 0.35)"
                  strokeWidth={1}
                />
                <circle cx={active.x} cy={active.y} r={7} fill={activeColor} opacity={0.18} />
                <circle
                  cx={active.x}
                  cy={active.y}
                  r={4}
                  fill="hsl(var(--card))"
                  stroke={activeColor}
                  strokeWidth={2.25}
                />
              </g>
            ) : coords.length ? (
              <circle
                cx={coords[coords.length - 1].x}
                cy={coords[coords.length - 1].y}
                r={3.5}
                fill={points[n - 1].value > threshold ? above : below}
              />
            ) : null}
          </svg>
        ) : null}

        <span
          className="pointer-events-none absolute right-0 -translate-y-full pb-0.5 text-[10px] font-medium text-muted-foreground"
          style={{ top: yGuide }}
        >
          {thresholdLabel}
        </span>

        <span className="sr-only" aria-live="polite">
          {activeIndex != null && points[activeIndex] ? describe(points[activeIndex]) : ""}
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
