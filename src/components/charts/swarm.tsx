"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { clamp } from "./geometry";

export interface SwarmItem {
  key: string;
  label: string;
  /** Distance from the line in the middle: positive is ahead. */
  offset: number;
  /** Bubble area. */
  size: number;
}

interface Placed extends SwarmItem {
  x: number;
  y: number;
  r: number;
}

/** Places the bubbles without any touching, making them all smaller until that works. */
function place(items: SwarmItem[], width: number, height: number, lo: number, hi: number): Placed[] {
  for (let shrink = 1; shrink > 0.3; shrink *= 0.88) {
    const placed = tryPlace(items, width, height, lo, hi, shrink);
    if (placed.fits) return placed.done;
  }
  return tryPlace(items, width, height, lo, hi, 0.3).done;
}

/** Biggest first, each as close to the middle row as it fits. */
function tryPlace(items: SwarmItem[], width: number, height: number, lo: number, hi: number, shrink: number) {
  const top = Math.max(1, ...items.map((i) => i.size));
  const room = width * height;
  const maxR = clamp(Math.sqrt(room / Math.max(6, items.length)) * 0.42, 16, 38) * shrink;
  const done: Placed[] = [];
  let fits = true;
  for (const item of [...items].sort((a, b) => b.size - a.size)) {
    const r = Math.max(7 * shrink, Math.sqrt(item.size / top) * maxR);
    const x = clamp(((item.offset - lo) / (hi - lo)) * width, r + 1, width - r - 1);
    let y: number | null = null;
    for (let step = 0; step < height; step += 2) {
      const options = [height / 2 - step, height / 2 + step].filter((v) => v - r >= 1 && v + r <= height - 1);
      const free = options.find((v) => done.every((d) => Math.hypot(d.x - x, d.y - v) >= d.r + r + 2));
      if (free !== undefined) {
        y = free;
        break;
      }
    }
    if (y === null) fits = false;
    done.push({ ...item, x, y: y ?? height / 2, r });
  }
  return { done, fits };
}

/**
 * Bubbles either side of a finish line: right of it is ahead, left is behind,
 * and a bubble's area is the money in it. Arrow keys walk them left to right.
 */
export function Swarm({
  items,
  height = 210,
  lineLabel,
  activeKey,
  onActiveChange,
  describe,
  delay = 0,
  label,
}: {
  items: SwarmItem[];
  height?: number;
  lineLabel: string;
  activeKey: string | null;
  onActiveChange: (key: string | null) => void;
  describe: (key: string) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const width = size.width;
  const far = Math.max(5, ...items.map((i) => Math.abs(i.offset)));
  const lo = Math.min(-far * 0.35, ...items.map((i) => i.offset)) - far * 0.14;
  const hi = Math.max(far * 0.35, ...items.map((i) => i.offset)) + far * 0.14;
  const placed = React.useMemo(
    () => (width > 0 ? place(items, width, height, lo, hi) : []),
    [items, width, height, lo, hi],
  );
  const line = ((0 - lo) / (hi - lo)) * width;
  const order = React.useMemo(() => [...items].sort((a, b) => a.offset - b.offset).map((i) => i.key), [items]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = activeKey ? order.indexOf(activeKey) : -1;
    const next =
      e.key === "ArrowRight"
        ? Math.min(order.length - 1, at + 1)
        : e.key === "ArrowLeft"
          ? Math.max(0, at === -1 ? order.length - 1 : at - 1)
          : null;
    if (next !== null) {
      e.preventDefault();
      onActiveChange(order[next]);
    } else if (e.key === "Escape") onActiveChange(null);
  };
  // The nearest bubble answers, so small ones are easy to hit.
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    let best: Placed | null = null;
    let distance = 14;
    for (const p of placed) {
      const d = Math.hypot(p.x - px, p.y - py) - p.r;
      if (d < distance) {
        distance = d;
        best = p;
      }
    }
    onActiveChange(best?.key ?? null);
  };

  return (
    <div>
      <div
        ref={ref}
        className="relative w-full touch-pan-y overflow-hidden rounded-2xl bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ height }}
        tabIndex={0}
        role="img"
        aria-label={`${label}. Use the left and right arrow keys to read each one.`}
        onKeyDown={onKeyDown}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => onActiveChange(null)}
        onBlur={() => onActiveChange(null)}
      >
        {width > 0 ? (
          <svg width={width} height={height} aria-hidden>
            <rect x={line} y={0} width={Math.max(0, width - line)} height={height} fill="hsl(var(--positive-fill) / 0.07)" />
            <line
              x1={line}
              x2={line}
              y1={0}
              y2={height}
              stroke="hsl(var(--foreground) / 0.55)"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            {placed.map((p, i) => {
              const color = p.offset >= 0 ? "hsl(var(--positive-fill))" : "hsl(var(--negative-fill))";
              const on = activeKey === p.key;
              // Room for about a word: 6px a letter at this size.
              const word = p.label.split(/\s+/)[0];
              const text = word.length * 5.8 < p.r * 1.75 ? word : "";
              return (
                <motion.g
                  key={p.key}
                  initial={reduce ? false : { x: line, y: height / 2, scale: 0, opacity: 0 }}
                  animate={{ x: p.x, y: p.y, scale: on ? 1.06 : 1, opacity: activeKey && !on ? 0.4 : 1 }}
                  transition={{
                    type: "spring",
                    stiffness: 120,
                    damping: 18,
                    delay: activeKey ? 0 : delay + i * 0.03,
                    opacity: { duration: 0.15 },
                  }}
                >
                  <circle r={p.r} fill={color} fillOpacity={0.26} stroke={color} strokeWidth={on ? 2.5 : 1.5} />
                  {text ? (
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="fill-foreground text-[10px] font-semibold"
                    >
                      {text}
                    </text>
                  ) : null}
                </motion.g>
              );
            })}
          </svg>
        ) : null}
        <span className="sr-only" aria-live="polite">
          {activeKey ? describe(activeKey) : ""}
        </span>
      </div>
      <div className="relative mt-2 h-4 text-[11px] text-muted-foreground" aria-hidden>
        <span className="absolute left-0">← Behind</span>
        {width > 0 ? (
          <span
            className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-foreground"
            style={{ left: clamp(line, 100, Math.max(100, width - 100)) }}
          >
            {lineLabel}
          </span>
        ) : null}
        <span className="absolute right-0">Ahead →</span>
      </div>
    </div>
  );
}
