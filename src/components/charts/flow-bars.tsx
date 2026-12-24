"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { clamp, monotonePath } from "./geometry";

export interface FlowPoint {
  label: string;
  income: number;
  expense: number;
}

export interface FlowSeriesVisibility {
  income: boolean;
  expense: boolean;
  trend: boolean;
}

/**
 * Money in above a zero line, money out below it, both on one scale, with an
 * optional running-net line on its own scale. Hover or drag to inspect a
 * period, click or tap to pin it, and use the arrow keys when focused.
 */
export function FlowBars({
  data,
  visible,
  activeIndex,
  pinnedIndex,
  onHover,
  onPin,
  formatTick,
  describe,
  height = 240,
  delay = 0,
  label,
}: {
  data: FlowPoint[];
  visible: FlowSeriesVisibility;
  activeIndex: number | null;
  pinnedIndex: number | null;
  onHover: (index: number | null) => void;
  onPin: (index: number | null) => void;
  formatTick: (value: number) => string;
  /** Screen-reader text for a period. */
  describe: (index: number) => string;
  height?: number;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const [boxRef, { width }] = useElementSize<HTMLDivElement>();
  const id = React.useId().replace(/:/g, "");
  const n = data.length;

  const padTop = 18;
  const padBottom = 26;
  const plotH = height - padTop - padBottom;
  const band = n > 0 ? width / n : 0;
  const barW = clamp(band * 0.56, 2, 26);
  const radius = Math.min(5, barW / 2);

  const maxIn = visible.income ? Math.max(0, ...data.map((d) => d.income)) : 0;
  const maxOut = visible.expense ? Math.max(0, ...data.map((d) => d.expense)) : 0;
  const totalSpan = maxIn + maxOut;
  // One scale for both sides: each side gets height in proportion to its peak.
  const upShare = totalSpan > 0 ? maxIn / totalSpan : visible.income ? 1 : visible.expense ? 0 : 0.5;
  const zeroY = padTop + plotH * upShare;
  const perUnit = totalSpan > 0 ? plotH / totalSpan : 0;

  // Running net, normalised to the plot on its own scale.
  const running = React.useMemo(() => {
    let sum = 0;
    return data.map((d) => (sum += d.income - d.expense));
  }, [data]);
  const runMin = Math.min(0, ...running);
  const runMax = Math.max(0, ...running);
  const runSpan = runMax - runMin || 1;
  const trendPath = React.useMemo(() => {
    if (!width || n < 2) return "";
    return monotonePath(
      running.map((value, i) => ({
        x: i * band + band / 2,
        y: padTop + 4 + (1 - (value - runMin) / runSpan) * (plotH - 8),
      }))
    );
  }, [running, width, n, band, runMin, runSpan, plotH]);

  const labelEvery = Math.max(1, Math.ceil(46 / Math.max(band, 1)));
  // The last period is always named, so any regular label too close to it steps aside.
  const showLabel = (i: number) => i === n - 1 || (i % labelEvery === 0 && (n - 1 - i) * band >= 46);
  const hasData = data.some((d) => d.income > 0 || d.expense > 0);

  const indexFromEvent = (event: React.PointerEvent<SVGRectElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    return clamp(Math.floor((x / rect.width) * n), 0, n - 1);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    const current = pinnedIndex ?? activeIndex ?? n - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight") next = Math.min(n - 1, current + (pinnedIndex == null ? 0 : 1));
    else if (event.key === "ArrowLeft") next = Math.max(0, current - (pinnedIndex == null ? 0 : 1));
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else if (event.key === "Escape") {
      onPin(null);
      event.preventDefault();
      return;
    } else return;
    event.preventDefault();
    onPin(next);
  };

  return (
    <div
      ref={boxRef}
      tabIndex={0}
      role="group"
      aria-label={`${label}. Use the left and right arrow keys to read each period.`}
      onKeyDown={onKeyDown}
      className="relative w-full touch-pan-y select-none rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-card"
      style={{ height }}
    >
      <span className="sr-only" aria-live="polite">
        {pinnedIndex != null ? describe(pinnedIndex) : ""}
      </span>
      {width > 0 ? (
        <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={`flow-in-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--positive-fill))" />
              <stop offset="100%" stopColor="hsl(var(--positive-fill))" stopOpacity={0.75} />
            </linearGradient>
            <linearGradient id={`flow-out-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="hsl(var(--negative-fill))" stopOpacity={0.75} />
              <stop offset="100%" stopColor="hsl(var(--negative-fill))" />
            </linearGradient>
          </defs>

          {/* Guides: the peaks on each side, labelled at the left. */}
          {maxIn > 0 ? (
            <Guide y={padTop} width={width} text={formatTick(maxIn)} />
          ) : null}
          {maxOut > 0 ? (
            <Guide y={padTop + plotH} width={width} text={`−${formatTick(maxOut)}`} below />
          ) : null}
          <line x1={0} x2={width} y1={zeroY} y2={zeroY} stroke="hsl(var(--border))" strokeWidth={1} />

          {/* Highlight behind the active period. */}
          <AnimatePresence>
            {activeIndex != null && n > 0 ? (
              <motion.rect
                key="highlight"
                initial={{ opacity: 0, attrX: activeIndex * band + 1 }}
                animate={{ opacity: 1, attrX: activeIndex * band + 1 }}
                exit={{ opacity: 0 }}
                transition={{ type: "spring", stiffness: 600, damping: 42 }}
                y={4}
                width={Math.max(band - 2, 2)}
                height={height - padBottom + 2}
                rx={Math.min(10, band / 2)}
                fill="hsl(var(--foreground) / 0.05)"
              />
            ) : null}
          </AnimatePresence>

          {data.map((d, i) => {
            const x = i * band + (band - barW) / 2;
            const hIn = d.income * perUnit;
            const hOut = d.expense * perUnit;
            const dim = activeIndex != null && activeIndex !== i;
            const wait = delay + (reduce ? 0 : Math.min(i * (0.5 / Math.max(n, 1)), 0.5));
            return (
              <g key={i} style={{ opacity: dim ? 0.38 : 1, transition: "opacity 160ms ease" }}>
                {visible.income ? (
                  <motion.rect
                    x={x}
                    width={barW}
                    rx={radius}
                    fill={`url(#flow-in-${id})`}
                    initial={reduce ? false : { attrY: zeroY - 1, height: 0 }}
                    animate={{ attrY: zeroY - 1 - hIn, height: hIn }}
                    transition={{ type: "spring", stiffness: 170, damping: 28, delay: wait }}
                  />
                ) : null}
                {visible.expense ? (
                  <motion.rect
                    x={x}
                    width={barW}
                    rx={radius}
                    fill={`url(#flow-out-${id})`}
                    initial={reduce ? false : { attrY: zeroY + 1, height: 0 }}
                    animate={{ attrY: zeroY + 1, height: hOut }}
                    transition={{ type: "spring", stiffness: 170, damping: 28, delay: wait + 0.08 }}
                  />
                ) : null}
              </g>
            );
          })}

          {visible.trend && trendPath ? (
            <motion.g
              key={`${n}-${width}`}
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: delay + 0.35 }}
            >
              <path d={trendPath} fill="none" stroke="hsl(var(--card))" strokeWidth={5} strokeLinecap="round" />
              <path d={trendPath} fill="none" stroke="hsl(var(--brand))" strokeWidth={2.25} strokeLinecap="round" />
              {activeIndex != null ? (
                <circle
                  cx={activeIndex * band + band / 2}
                  cy={padTop + 4 + (1 - (running[activeIndex] - runMin) / runSpan) * (plotH - 8)}
                  r={4.5}
                  fill="hsl(var(--brand))"
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                />
              ) : null}
            </motion.g>
          ) : null}

          {/* Period labels, thinned so they never collide. */}
          {data.map((d, i) =>
            showLabel(i) ? (
              <text
                key={`label-${i}`}
                x={i * band + band / 2}
                y={height - 6}
                textAnchor="middle"
                className="fill-muted-foreground text-[10.5px]"
                style={{ fontWeight: activeIndex === i ? 600 : 400 }}
              >
                {d.label}
              </text>
            ) : null
          )}

          {/* Pointer surface. */}
          {n > 0 ? (
            <rect
              x={0}
              y={0}
              width={width}
              height={height}
              fill="transparent"
              style={{ cursor: "pointer" }}
              onPointerMove={(event) => onHover(indexFromEvent(event))}
              onPointerDown={(event) => onHover(indexFromEvent(event))}
              onPointerLeave={() => onHover(null)}
              onClick={(event) => {
                const index = indexFromEvent(event as unknown as React.PointerEvent<SVGRectElement>);
                onPin(pinnedIndex === index ? null : index);
              }}
            />
          ) : null}
        </svg>
      ) : null}

      {!hasData && width > 0 ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <p className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">No income or spending in this period</p>
        </div>
      ) : null}
    </div>
  );
}

function Guide({ y, width, text, below = false }: { y: number; width: number; text: string; below?: boolean }) {
  return (
    <g>
      <line x1={0} x2={width} y1={y} y2={y} stroke="hsl(var(--border))" strokeDasharray="3 4" />
      <text x={0} y={below ? y - 4 : y - 5} className="fill-muted-foreground text-[10px]">
        {text}
      </text>
    </g>
  );
}
