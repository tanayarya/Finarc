"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { clamp, linePath, type Point } from "./geometry";

export interface Landing {
  key: string;
  label: string;
  /** When the money left, and when it lands (epoch ms). */
  start: number;
  end: number;
  value: number;
  color: string;
}

const DAY_MS = 86_400_000;

/**
 * Money on its way back: each deposit is an arc from the day it was made to the
 * day it lands, solid as far as it has travelled. The spot on the ground is as
 * big as the amount that lands there.
 */
export function LandingArcs({
  items,
  now,
  height = 190,
  activeKey,
  onActiveChange,
  describe,
  delay = 0,
  label,
}: {
  /** Soonest first. */
  items: Landing[];
  now: number;
  height?: number;
  activeKey: string | null;
  onActiveChange: (key: string | null) => void;
  describe: (key: string) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const width = size.width;
  const last = Math.max(now + 90 * DAY_MS, ...items.map((i) => i.end));
  const ahead = last - now;
  // The past only needs enough room to show that the arcs started there.
  const from = Math.max(now - ahead * 0.3, Math.min(now - 30 * DAY_MS, ...items.map((i) => i.start)));
  const pad = 20;
  const x = (t: number) => pad + ((t - from) / (last - from)) * (width - pad * 2);
  const ground = height - 30;
  const biggest = Math.max(1, ...items.map((i) => i.value));
  const radius = (v: number) => 5 + Math.sqrt(v / biggest) * 11;
  const longest = Math.max(1, ...items.map((i) => i.end - i.start));

  const arc = (item: Landing, t0: number, t1: number): Point[] => {
    const lift = (0.3 + 0.7 * Math.sqrt((item.end - item.start) / longest)) * (ground - 14);
    return Array.from({ length: 41 }, (_, i) => {
      const t = t0 + ((t1 - t0) * i) / 40;
      return { x: x(item.start + (item.end - item.start) * t), y: ground - lift * 4 * t * (1 - t) };
    });
  };

  // Round spacing: months for a short horizon, years for a long one.
  const marks = React.useMemo(() => {
    const months = ahead / (30.4 * DAY_MS);
    const every = months <= 7 ? 1 : months <= 15 ? 3 : months <= 30 ? 6 : months <= 80 ? 12 : 24;
    const out: Array<{ t: number; label: string }> = [];
    const cursor = new Date(now);
    cursor.setDate(1);
    cursor.setHours(0, 0, 0, 0);
    for (let i = 0; i < 400; i += 1) {
      cursor.setMonth(cursor.getMonth() + 1);
      if (cursor.getTime() > last) break;
      const sinceEpoch = cursor.getFullYear() * 12 + cursor.getMonth();
      if (sinceEpoch % every !== 0) continue;
      out.push({
        t: cursor.getTime(),
        label:
          every >= 12
            ? String(cursor.getFullYear())
            : cursor.toLocaleDateString("en-US", {
                month: "short",
                ...(cursor.getMonth() === 0 ? { year: "2-digit" } : {}),
              }),
      });
    }
    return out;
  }, [ahead, last, now]);

  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best: string | null = null;
    let distance = 36;
    for (const item of items) {
      const d = Math.abs(x(item.end) - px);
      if (d < distance) {
        distance = d;
        best = item.key;
      }
    }
    onActiveChange(best);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = items.findIndex((i) => i.key === activeKey);
    const next =
      e.key === "ArrowRight" ? Math.min(items.length - 1, at + 1) : e.key === "ArrowLeft" ? Math.max(0, at - 1) : null;
    if (next !== null && items[next]) {
      e.preventDefault();
      onActiveChange(items[next].key);
    } else if (e.key === "Escape") onActiveChange(null);
  };

  return (
    <div
      ref={ref}
      className="relative w-full touch-pan-y overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        <>
          <svg width={width} height={height} aria-hidden>
            {marks.map((m) => (
              <line
                key={m.t}
                x1={x(m.t)}
                x2={x(m.t)}
                y1={10}
                y2={ground}
                stroke="hsl(var(--border))"
                strokeDasharray="2 4"
              />
            ))}
            <line x1={0} x2={width} y1={ground} y2={ground} stroke="hsl(var(--border))" strokeWidth={2} />
            <line x1={x(now)} x2={x(now)} y1={6} y2={ground} stroke="hsl(var(--foreground) / 0.4)" />

            {items.map((item, i) => {
              const done = clamp((now - item.start) / (item.end - item.start || 1), 0, 1);
              const travelled = arc(item, 0, done);
              const here = travelled[travelled.length - 1];
              const dim = activeKey !== null && activeKey !== item.key;
              return (
                <g key={item.key} style={{ opacity: dim ? 0.18 : 1, transition: "opacity 0.15s" }}>
                  <path
                    d={linePath(arc(item, done, 1))}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={1.75}
                    strokeDasharray="1 5"
                    strokeLinecap="round"
                  />
                  <motion.path
                    d={linePath(travelled)}
                    fill="none"
                    stroke={item.color}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    initial={reduce ? false : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: delay + i * 0.06 }}
                  />
                  <motion.circle
                    cx={x(item.end)}
                    cy={ground}
                    fill={item.color}
                    fillOpacity={0.3}
                    stroke={item.color}
                    strokeWidth={activeKey === item.key ? 2.5 : 1.5}
                    initial={reduce ? false : { r: 0 }}
                    animate={{ r: radius(item.value) }}
                    transition={{ type: "spring", stiffness: 180, damping: 16, delay: delay + 0.5 + i * 0.06 }}
                  />
                  {here.x > 0 ? (
                    <circle cx={here.x} cy={here.y} r={4} fill={item.color} stroke="hsl(var(--card))" strokeWidth={2} />
                  ) : null}
                </g>
              );
            })}
          </svg>
          <div className="absolute inset-x-0 bottom-0 h-3.5 text-[10px] text-muted-foreground" aria-hidden>
            <span className="absolute -translate-x-1/2 font-medium text-foreground" style={{ left: x(now) }}>
              Today
            </span>
            {marks
              .filter((m) => x(m.t) - x(now) > 34 && x(m.t) < width - 14)
              .map((m) => (
                <span key={m.t} className="absolute -translate-x-1/2" style={{ left: x(m.t) }}>
                  {m.label}
                </span>
              ))}
          </div>
        </>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {activeKey ? describe(activeKey) : ""}
      </span>
    </div>
  );
}
