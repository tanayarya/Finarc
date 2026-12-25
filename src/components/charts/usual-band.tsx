"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";
import { clamp, monotonePath, round } from "./geometry";

/** The most of the height the band may take. */
const WIDEST = 0.3;

/**
 * One line through a soft band that marks the usual range. The line stays quiet
 * inside the band and takes colour only where it runs above it, so the eye goes
 * to the months that broke away. The parent owns the readout.
 */
export function UsualBand({
  points,
  low,
  high,
  bandLabel,
  color,
  activeIndex,
  onActiveChange,
  describe,
  delay = 0,
  label,
  className,
}: {
  points: Array<{ key: string; label: string; value: number }>;
  low: number;
  high: number;
  bandLabel: React.ReactNode;
  color: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  /** Read out for the pointed-at month, or for the whole year when null. */
  describe: (index: number | null) => string;
  delay?: number;
  label: string;
  /** Sets the height of the plot. */
  className?: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const n = points.length;
  const values = points.map((p) => p.value);

  const peak = Math.max(1, high, ...values);
  const bottom = Math.min(low, ...values);
  // The band sits a little above the floor, with room for its label underneath the line.
  const base = Math.max(0, bottom - (peak - bottom) * 0.12);
  // A steady year would otherwise zoom in until the band filled the plot.
  const slack = Math.max(0, (high - low) / WIDEST - (peak - base)) / 2;
  const top = peak + slack;
  const floor = base - slack;
  const side = 8;
  const x = (i: number) => side + (n <= 1 ? 0.5 : i / (n - 1)) * Math.max(0, width - side * 2);
  const y = (v: number) => 10 + (1 - (clamp(v, floor, top) - floor) / Math.max(1e-9, top - floor)) * Math.max(0, height - 14);
  const line = monotonePath(points.map((p, i) => ({ x: round(x(i)), y: round(y(p.value)) })));
  const upper = round(y(high));
  const lower = round(y(low));
  const mark = activeIndex ?? n - 1;

  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = (e.clientX - box.left - side) / Math.max(1, box.width - side * 2);
    onActiveChange(clamp(Math.round(share * (n - 1)), 0, n - 1));
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const from = activeIndex ?? n;
    const to = e.key === "ArrowRight" ? Math.min(n - 1, from + 1) : e.key === "ArrowLeft" ? Math.max(0, from - 1) : null;
    if (to !== null) {
      e.preventDefault();
      onActiveChange(to);
    } else if (e.key === "Escape") onActiveChange(null);
  };

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={`${label}. Use the left and right arrow keys to read each month.`}
      className="touch-pan-y rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-8 focus-visible:ring-offset-card"
      onPointerDown={point}
      onPointerMove={point}
      onPointerLeave={() => onActiveChange(null)}
      onBlur={() => onActiveChange(null)}
      onKeyDown={onKeyDown}
    >
      <div ref={ref} className={cn("relative", className)} aria-hidden>
        {width > 0 && height > 0 && n > 0 ? (
          <svg width={width} height={height} className="absolute inset-0 overflow-visible">
            <defs>
              <clipPath id={`${id}-above`}>
                <rect x={-8} y={-10} width={width + 16} height={upper + 10} />
              </clipPath>
              <clipPath id={`${id}-wipe`}>
                <motion.rect
                  x={-8}
                  y={-20}
                  height={height + 40}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: width + 16 }}
                  transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay }}
                />
              </clipPath>
            </defs>
            <rect x={0} y={upper} width={width} height={Math.max(2, lower - upper)} rx={10} fill="hsl(var(--muted))" />
            <g clipPath={`url(#${id}-wipe)`}>
              <path d={line} fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity={0.7} strokeWidth={2.5} strokeLinecap="round" />
              <g clipPath={`url(#${id}-above)`}>
                <path d={`${line}L${round(x(n - 1))},${upper}L${round(x(0))},${upper}Z`} fill={color} fillOpacity={0.16} />
                <path d={line} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" />
              </g>
            </g>
            {activeIndex !== null ? (
              <line x1={x(mark)} x2={x(mark)} y1={0} y2={height} stroke="hsl(var(--foreground))" strokeOpacity={0.25} />
            ) : null}
            <motion.circle
              cx={x(mark)}
              cy={y(values[mark])}
              r={5.5}
              fill={values[mark] > high ? color : "hsl(var(--muted-foreground))"}
              stroke="hsl(var(--card))"
              strokeWidth={2.5}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2, delay: activeIndex === null ? delay + 0.8 : 0 }}
            />
          </svg>
        ) : null}
      </div>
      <div className="relative mt-2 h-4 text-[11px] leading-4 text-muted-foreground" style={{ marginInline: side }} aria-hidden>
        {points.map((p, i) => (
          <span
            key={p.key}
            className={cn(
              "absolute whitespace-nowrap",
              i === 0 ? "-ml-2" : i === n - 1 ? "-mr-2" : "-translate-x-1/2",
              // Every third month on a phone, always with the latest.
              (n - 1 - i) % 3 !== 0 && "hidden @2xl:block",
              activeIndex === i && "font-semibold text-foreground",
            )}
            style={i === n - 1 ? { right: 0 } : { left: `${(i / Math.max(1, n - 1)) * 100}%` }}
          >
            {p.label}
          </span>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground" aria-hidden>
        <span className="h-3 w-5 rounded-[4px] bg-muted" />
        {bandLabel}
      </div>
      <span className="sr-only" aria-live="polite">
        {describe(activeIndex)}
      </span>
    </div>
  );
}
