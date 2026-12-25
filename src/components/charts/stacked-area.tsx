"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { distinctTicks, monotonePath, round } from "./geometry";

export interface AreaLayer {
  key: string;
  label: string;
  color: string;
  /** Drawn below the zero line (e.g. debts). Values stay positive in the data. */
  negative?: boolean;
}

export interface StackedPoint {
  key: string;
  label: string;
  values: Record<string, number>;
  /** The line drawn over the layers (e.g. net worth). */
  total: number;
}

/** A monotone path walked backwards, to close the bottom edge of a band. */
function reversedEdge(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) return "";
  return monotonePath([...points].reverse()).replace(/^M/, "L");
}

/**
 * Layers stacked from zero: what you own builds up above the line, what you
 * owe hangs below it, and the total rides on top. Scrub with the pointer or
 * the arrow keys; the parent shows the readout.
 */
export function StackedArea({
  points,
  layers,
  height = 240,
  totalColor = "hsl(var(--foreground))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  delay = 0,
  label,
}: {
  points: StackedPoint[];
  layers: AreaLayer[];
  height?: number;
  totalColor?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (point: StackedPoint) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const clipId = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = points.length;
  const up = layers.filter((l) => !l.negative);
  const down = layers.filter((l) => l.negative);

  const value = (p: StackedPoint, key: string) => Math.max(0, p.values[key] ?? 0);
  const hiRaw = Math.max(
    1,
    ...points.map((p) =>
      Math.max(
        p.total,
        up.reduce((s, l) => s + value(p, l.key), 0),
      ),
    ),
  );
  const loRaw = Math.min(0, ...points.map((p) => Math.min(p.total, -down.reduce((s, l) => s + value(p, l.key), 0))));
  const hi = hiRaw * 1.08;
  const lo = loRaw < 0 ? loRaw * 1.15 : 0;

  const padTop = 10;
  const padBottom = 8;
  const plot = height - padTop - padBottom;
  const left = 0;
  const width = size.width;
  const x = (i: number) => (n <= 1 ? width / 2 : left + (i / (n - 1)) * width);
  const y = (v: number) => padTop + ((hi - v) / (hi - lo || 1)) * plot;

  // Bands: each layer between the running sum below it and the sum including it.
  const bands: Array<{ layer: AreaLayer; d: string }> = [];
  const stack = (group: AreaLayer[], sign: 1 | -1) => {
    let base = points.map(() => 0);
    for (const layer of group) {
      const next = points.map((p, i) => base[i] + sign * value(p, layer.key));
      const top = next.map((v, i) => ({ x: round(x(i)), y: round(y(v)) }));
      const bottom = base.map((v, i) => ({ x: round(x(i)), y: round(y(v)) }));
      if (top.length > 1) bands.push({ layer, d: `${monotonePath(top)} ${reversedEdge(bottom)} Z` });
      base = next;
    }
  };
  stack(up, 1);
  stack(down, -1);

  const totals = points.map((p, i) => ({ x: round(x(i)), y: round(y(p.total)) }));
  const totalLine = totals.length > 1 ? monotonePath(totals) : "";
  const active = activeIndex != null ? totals[activeIndex] : null;
  // Both ends first, then their halves where there is room for another label.
  const ticks: number[] = [];
  for (const t of [hiRaw, loRaw, hiRaw / 2, loRaw / 2].sort((a, b) => Math.abs(b) - Math.abs(a))) {
    if (t !== 0 && ticks.every((other) => Math.abs(y(other) - y(t)) >= 28)) ticks.push(t);
  }

  const indexFromPointer = (clientX: number, rect: DOMRect) => {
    if (n <= 1) return 0;
    const t = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex ?? n - 1;
    const step = e.shiftKey ? 3 : 1;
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
        {width > 0 && n > 0 ? (
          <>
            {distinctTicks(ticks, formatAxis).map((t) => (
              <span
                key={t}
                className="tabular pointer-events-none absolute left-0 -translate-y-full pb-0.5 text-[10px] text-muted-foreground"
                style={{ top: y(t) }}
              >
                {formatAxis(t)}
              </span>
            ))}
            <svg width={width} height={height} className="overflow-visible" aria-hidden>
              <defs>
                <clipPath id={clipId}>
                  <motion.rect
                    x={0}
                    y={-4}
                    height={height + 8}
                    initial={reduce ? false : { width: 0 }}
                    animate={{ width: width + 8 }}
                    transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay }}
                  />
                </clipPath>
              </defs>
              {ticks.map((t) => (
                <line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="3 4" />
              ))}
              <g clipPath={`url(#${clipId})`}>
                {bands.map(({ layer, d }) => (
                  <path key={layer.key} d={d} fill={layer.color} fillOpacity={layer.negative ? 0.5 : 0.32} />
                ))}
                {lo < 0 ? <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="hsl(var(--foreground) / 0.25)" /> : null}
                {totalLine ? (
                  <path
                    d={totalLine}
                    fill="none"
                    stroke={totalColor}
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}
              </g>
              {active ? (
                <g>
                  <line x1={active.x} x2={active.x} y1={0} y2={height} stroke="hsl(var(--foreground) / 0.35)" />
                  <circle cx={active.x} cy={active.y} r={7} fill={totalColor} opacity={0.15} />
                  <circle
                    cx={active.x}
                    cy={active.y}
                    r={4}
                    fill="hsl(var(--card))"
                    stroke={totalColor}
                    strokeWidth={2.25}
                  />
                </g>
              ) : totals.length ? (
                <circle cx={totals[totals.length - 1].x} cy={totals[totals.length - 1].y} r={3.5} fill={totalColor} />
              ) : null}
            </svg>
          </>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {activeIndex != null && points[activeIndex] ? describe(points[activeIndex]) : ""}
        </span>
      </div>
      {n > 0 ? (
        <div className="mt-2 flex justify-between text-[10px] text-muted-foreground" aria-hidden>
          <span>{points[0].label}</span>
          {n > 4 ? <span>{points[Math.floor((n - 1) / 2)].label}</span> : null}
          <span>{points[n - 1].label}</span>
        </div>
      ) : null}
    </div>
  );
}
