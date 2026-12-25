"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { distinctTicks, clamp, linePath, round, type Point } from "./geometry";

export interface TideDay {
  /** "YYYY-MM-DD" */
  key: string;
  label: string;
  /** Balance expected (or recorded) at the end of the day: the water level. */
  level: number;
  /** Upper edge of the band: the balance if only scheduled items happen. Equal to `level` in the past. */
  ceiling: number;
  moneyIn: number;
  moneyOut: number;
}

const RAIL = 64;

/**
 * A cash balance drawn as a water level: what happened up to today, then where
 * it is heading, with a band above for the part that depends on everyday
 * spending. Under it, a rail of pins shows the money that moves the level: in
 * above the line, out below it. Scrub with the pointer or arrow keys.
 */
export function Tide({
  days,
  todayIndex,
  lowIndex,
  height = 230,
  color = "hsl(var(--viz-6))",
  activeIndex,
  onActiveChange,
  formatAxis,
  describe,
  lowLabel,
  delay = 0,
  label,
}: {
  days: TideDay[];
  todayIndex: number;
  /** The lowest coming day, called out on the chart. */
  lowIndex: number;
  height?: number;
  color?: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  formatAxis: (value: number) => string;
  describe: (day: TideDay) => string;
  lowLabel: string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const n = days.length;
  const width = size.width;

  const values = days.flatMap((d) => [d.level, d.ceiling]);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  // Zero is shown whenever it is close enough to matter; otherwise the scale is fitted.
  const nearZero = rawMin < rawMax * 0.35;
  const spread = Math.max(rawMax - rawMin, rawMax * 0.04, 1);
  const lo = nearZero ? Math.min(0, rawMin) - (rawMin < 0 ? spread * 0.08 : 0) : rawMin - spread * 0.55;
  const hi = rawMax + spread * 0.16;
  const x = (i: number) => (n <= 1 ? width / 2 : (i / (n - 1)) * width);
  const y = (v: number) => 10 + (1 - (v - lo) / (hi - lo || 1)) * (height - 14);

  // A balance holds still until money moves, so the line steps instead of sloping.
  const stepped = (pick: (d: TideDay) => number, from: number, to: number): Point[] => {
    const points: Point[] = [];
    for (let i = from; i <= to; i += 1) {
      const p = { x: round(x(i)), y: round(y(pick(days[i]))) };
      const prev = points[points.length - 1];
      if (prev && Math.abs(prev.y - p.y) > 3) points.push({ x: p.x, y: prev.y });
      points.push(p);
    }
    return points;
  };
  const past = stepped((d) => d.level, 0, todayIndex);
  const future = stepped((d) => d.level, todayIndex, n - 1);
  const ceiling = stepped((d) => d.ceiling, todayIndex, n - 1);
  const water = [...past, ...future];
  const area = width > 0 ? `${linePath(water)} L ${width} ${height} L 0 ${height} Z` : "";
  const band = `${linePath(ceiling)} ${linePath([...future].reverse()).replace(/^M/, "L")} Z`;

  const ticks = [0.25, 0.6, 0.95].map((t) => lo + (hi - lo) * t).filter((t) => !nearZero || t > 0);
  const biggest = Math.max(1, ...days.flatMap((d) => [d.moneyIn, d.moneyOut]));
  const pin = (amount: number) => (amount > 0 ? 6 + Math.sqrt(amount / biggest) * (RAIL / 2 - 12) : 0);
  const railY = height + 14 + RAIL / 2;

  const active = activeIndex !== null && days[activeIndex] ? activeIndex : null;
  const pick = (clientX: number, rect: DOMRect) =>
    clamp(Math.round(((clientX - rect.left) / rect.width) * (n - 1)), 0, n - 1);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = active ?? todayIndex;
    const step = e.shiftKey ? 7 : 1;
    const next =
      e.key === "ArrowRight"
        ? Math.min(n - 1, at + step)
        : e.key === "ArrowLeft"
          ? Math.max(0, at - step)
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

  const months = days
    .map((d, i) => ({ i, day: d.key.slice(8), label: d.label.split(" ")[0] }))
    .filter((d) => d.day === "01");
  const low = days[lowIndex];
  const lowX = clamp(x(lowIndex), 62, Math.max(62, width - 62));

  return (
    <div
      ref={ref}
      className="relative w-full touch-pan-y rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ height: height + 14 + RAIL + 20 }}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Use the left and right arrow keys to read each day; hold Shift to move a week.`}
      onKeyDown={onKeyDown}
      onPointerMove={(e) => onActiveChange(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
      onPointerDown={(e) => onActiveChange(pick(e.clientX, e.currentTarget.getBoundingClientRect()))}
      onPointerLeave={() => onActiveChange(null)}
      onBlur={() => onActiveChange(null)}
    >
      {width > 0 && n > 1 ? (
        <>
          <svg width={width} height={height + 14 + RAIL} className="overflow-visible" aria-hidden>
            <defs>
              <linearGradient id={`${id}-water`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.34} />
                <stop offset="100%" stopColor={color} stopOpacity={0.03} />
              </linearGradient>
              <pattern id={`${id}-hatch`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" x2="0" y1="0" y2="6" stroke={color} strokeWidth="1.5" strokeOpacity={0.4} />
              </pattern>
              <clipPath id={`${id}-reveal`}>
                <motion.rect
                  x={-10}
                  y={-20}
                  height={height + 40}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: width + 20 }}
                  transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay }}
                />
              </clipPath>
            </defs>

            {ticks.map((t) => (
              <line key={t} x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="hsl(var(--border))" strokeDasharray="2 4" />
            ))}
            {nearZero ? (
              <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke="hsl(var(--negative-fill))" strokeWidth={1.5} />
            ) : null}

            <g clipPath={`url(#${id}-reveal)`}>
              <path d={area} fill={`url(#${id}-water)`} />
              <path d={band} fill={`url(#${id}-hatch)`} />
              <path d={linePath(ceiling)} fill="none" stroke={color} strokeOpacity={0.55} strokeWidth={1.25} />
              <path
                d={linePath(past)}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d={linePath(future)}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeDasharray="1 5"
                strokeLinecap="round"
              />
            </g>

            {/* Today splits what happened from what is coming. */}
            <line
              x1={x(todayIndex)}
              x2={x(todayIndex)}
              y1={4}
              y2={railY + RAIL / 2}
              stroke="hsl(var(--foreground) / 0.35)"
            />

            {/* The rail: money in above, money out below. */}
            <line x1={0} x2={width} y1={railY} y2={railY} stroke="hsl(var(--border))" strokeWidth={2} />
            {days.map((d, i) =>
              d.moneyIn > 0 || d.moneyOut > 0 ? (
                <motion.g
                  key={d.key}
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: active === null || active === i ? (i < todayIndex ? 0.45 : 1) : 0.3 }}
                  transition={{ duration: 0.3, delay: active === null ? delay + 0.4 + (i / n) * 0.6 : 0 }}
                >
                  {d.moneyIn > 0 ? (
                    <>
                      <line
                        x1={x(i)}
                        x2={x(i)}
                        y1={railY}
                        y2={railY - pin(d.moneyIn)}
                        stroke="hsl(var(--positive-fill))"
                        strokeWidth={2}
                      />
                      <circle cx={x(i)} cy={railY - pin(d.moneyIn)} r={4} fill="hsl(var(--positive-fill))" />
                    </>
                  ) : null}
                  {d.moneyOut > 0 ? (
                    <>
                      <line
                        x1={x(i)}
                        x2={x(i)}
                        y1={railY}
                        y2={railY + pin(d.moneyOut)}
                        stroke="hsl(var(--negative-fill))"
                        strokeWidth={2}
                      />
                      <circle cx={x(i)} cy={railY + pin(d.moneyOut)} r={4} fill="hsl(var(--negative-fill))" />
                    </>
                  ) : null}
                </motion.g>
              ) : null,
            )}

            {active === null && low ? (
              <g>
                <circle cx={x(lowIndex)} cy={y(low.level)} r={9} fill="hsl(var(--caution-fill))" opacity={0.22} />
                <circle
                  cx={x(lowIndex)}
                  cy={y(low.level)}
                  r={4.5}
                  fill="hsl(var(--caution-fill))"
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                />
              </g>
            ) : null}
            {active !== null ? (
              <g>
                <line
                  x1={x(active)}
                  x2={x(active)}
                  y1={0}
                  y2={railY + RAIL / 2}
                  stroke="hsl(var(--foreground) / 0.45)"
                />
                <circle
                  cx={x(active)}
                  cy={y(days[active].level)}
                  r={5}
                  fill="hsl(var(--card))"
                  stroke={color}
                  strokeWidth={2.5}
                />
              </g>
            ) : null}
          </svg>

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
          {active === null && low ? (
            <span
              className="tabular pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-full bg-caution-fill/15 px-2 py-0.5 text-[10px] font-semibold text-caution"
              style={{ left: lowX, top: Math.min(y(low.level) + 14, height - 16) }}
              aria-hidden
            >
              {lowLabel}
            </span>
          ) : null}
          <div className="absolute inset-x-0 bottom-0 h-3.5 text-[10px] text-muted-foreground" aria-hidden>
            <span
              className="absolute -translate-x-1/2 font-medium text-foreground"
              style={{ left: clamp(x(todayIndex), 16, width - 16) }}
            >
              Today
            </span>
            {months
              .filter((m) => Math.abs(x(m.i) - x(todayIndex)) > 38 && x(m.i) < width - 14)
              .map((m) => (
                <span key={m.i} className="absolute -translate-x-1/2" style={{ left: clamp(x(m.i), 12, width) }}>
                  {m.label}
                </span>
              ))}
          </div>
        </>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {active !== null ? describe(days[active]) : ""}
      </span>
    </div>
  );
}
