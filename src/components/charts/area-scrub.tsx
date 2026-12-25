"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { monotonePath, round } from "./geometry";

export interface ScrubPoint {
  key: string;
  /** Short x label, e.g. "Dec 4". */
  label: string;
  value: number;
}

/**
 * A smooth area line you can scrub with the pointer or the arrow keys. The
 * parent owns the readout: it receives the active index and shows the value.
 */
export function AreaScrub({
  points,
  height = 180,
  color = "hsl(var(--brand))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: ScrubPoint[];
  height?: number;
  color?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  /** Sentence read out for the active point. */
  describe: (point: ScrubPoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const gradientId = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;

  const values = points.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 1;
  }
  // A line resting on zero has no scale worth labelling.
  const resting = n === 0 || (max === 0 && min === 0);
  if (max === min) {
    max += Math.abs(max) * 0.05 || 1;
    min -= Math.abs(min) * 0.05 || 1;
  }
  const padTop = 14;
  const padBottom = 6;
  const plot = height - padTop - padBottom;
  const x = (i: number) => (n <= 1 ? size.width / 2 : (i / (n - 1)) * size.width);
  const y = (v: number) => padTop + ((max - v) / (max - min)) * plot;

  const coords = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.value)) }));
  const line = coords.length > 1 ? monotonePath(coords) : "";
  const area = line ? `${line} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z` : "";
  const active = activeIndex != null ? coords[activeIndex] : null;

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const t = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex ?? n - 1;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onActiveChange(Math.min(n - 1, current + 1));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onActiveChange(Math.max(0, current - 1));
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
        {/* Axis bounds, top and bottom. */}
        <span className="pointer-events-none absolute left-0 top-0 text-[10px] text-muted-foreground tabular">
          {resting ? null : formatAxis(max)}
        </span>
        <span className="pointer-events-none absolute bottom-1 left-0 text-[10px] text-muted-foreground tabular">
          {resting || (/\d/.test(formatAxis(min)) && formatAxis(min) === formatAxis(max)) ? null : formatAxis(min)}
        </span>

        {size.width > 0 && n > 0 ? (
          <svg width={size.width} height={height} className="overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.22} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <line x1={0} x2={size.width} y1={padTop} y2={padTop} stroke="hsl(var(--border))" strokeDasharray="3 4" />
            <line
              x1={0}
              x2={size.width}
              y1={height - padBottom}
              y2={height - padBottom}
              stroke="hsl(var(--border))"
              strokeDasharray="3 4"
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
                <circle cx={active.x} cy={active.y} r={7} fill={color} opacity={0.18} />
                <circle cx={active.x} cy={active.y} r={4} fill="hsl(var(--card))" stroke={color} strokeWidth={2.25} />
              </g>
            ) : coords.length ? (
              <circle cx={coords[coords.length - 1].x} cy={coords[coords.length - 1].y} r={3.5} fill={color} />
            ) : null}
          </svg>
        ) : null}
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
