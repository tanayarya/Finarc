"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { ringSegment } from "./geometry";

export interface SunburstGroup {
  key: string;
  label: string;
  color: string;
  value: number;
  children: Array<{ key: string; label: string; value: number }>;
}

/**
 * Two rings: groups on the inside, each group's members on the outside in
 * fading shades of the group colour. Point at either ring or move through the
 * groups with the arrow keys; the parent owns the readout in the centre.
 */
export function Sunburst({
  groups,
  size = 220,
  activeKey,
  onActiveChange,
  center,
  describe,
  delay = 0,
  label,
}: {
  groups: SunburstGroup[];
  size?: number;
  /** A group key or a child key. */
  activeKey: string | null;
  onActiveChange: (key: string | null) => void;
  center?: React.ReactNode;
  /** Screen-reader text for the active group or child. */
  describe?: (key: string) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const maskId = React.useId().replace(/:/g, "");
  const c = size / 2;
  const innerIn = size * 0.27;
  const innerOut = size * 0.375;
  const outerIn = innerOut + 3;
  const outerOut = c - 1;
  const total = groups.reduce((s, g) => s + Math.max(0, g.value), 0);
  const gap = groups.length > 1 ? 0.8 : 0;

  // Lay out angles once: 0° at 12 o'clock.
  let cursor = -90;
  const layout = groups.map((g) => {
    const sweep = total > 0 ? (Math.max(0, g.value) / total) * 360 : 0;
    const start = cursor;
    cursor += sweep;
    const childTotal = g.children.reduce((s, ch) => s + Math.max(0, ch.value), 0) || 1;
    let inner = start;
    const children = g.children.map((ch, i) => {
      const chSweep = (Math.max(0, ch.value) / childTotal) * sweep;
      const chStart = inner;
      inner += chSweep;
      const shade = g.children.length > 1 ? 0.95 - (0.5 * i) / (g.children.length - 1) : 0.95;
      return { ...ch, start: chStart, end: chStart + chSweep, shade };
    });
    return { ...g, start, end: start + sweep, children };
  });

  const activeGroup = layout.find((g) => g.key === activeKey || g.children.some((ch) => ch.key === activeKey)) ?? null;
  const activeChild = activeGroup?.children.find((ch) => ch.key === activeKey) ?? null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!groups.length) return;
    const i = activeGroup ? groups.findIndex((g) => g.key === activeGroup.key) : -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onActiveChange(groups[(i + 1) % groups.length].key);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onActiveChange(groups[(i - 1 + groups.length) % groups.length].key);
    } else if (e.key === "Escape") {
      onActiveChange(null);
    }
  };

  const seg = (start: number, end: number, rIn: number, rOut: number) =>
    ringSegment(
      c,
      c,
      rIn,
      rOut,
      start + (end - start > gap * 2 ? gap / 2 : 0),
      end - (end - start > gap * 2 ? gap / 2 : 0),
    );

  return (
    <div
      className="relative mx-auto rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ width: size, height: size, maxWidth: "100%", aspectRatio: "1 / 1" }}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Use the arrow keys to read each group.`}
      onKeyDown={onKeyDown}
      onPointerLeave={() => onActiveChange(null)}
      onBlur={() => onActiveChange(null)}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full" aria-hidden>
        <defs>
          <mask id={maskId}>
            {/* A sweep from 12 o'clock reveals the rings on entrance. */}
            <motion.circle
              cx={c}
              cy={c}
              r={c / 2}
              fill="none"
              stroke="white"
              strokeWidth={c}
              transform={`rotate(-90 ${c} ${c})`}
              initial={reduce ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay }}
            />
          </mask>
        </defs>
        <g mask={`url(#${maskId})`}>
          {layout.map((g) => {
            const groupDim = activeGroup != null && activeGroup.key !== g.key;
            return (
              <g key={g.key} style={{ opacity: groupDim ? 0.3 : 1, transition: "opacity 200ms" }}>
                <path
                  d={seg(g.start, g.end, innerIn, innerOut)}
                  fill={g.color}
                  onPointerEnter={() => onActiveChange(g.key)}
                />
                {g.children.map((ch) => {
                  const childDim = activeChild != null && activeChild.key !== ch.key;
                  return (
                    <path
                      key={ch.key}
                      d={seg(ch.start, ch.end, outerIn, outerOut)}
                      fill={g.color}
                      fillOpacity={childDim ? ch.shade * 0.45 : ch.shade}
                      style={{ transition: "fill-opacity 200ms" }}
                      onPointerEnter={() => onActiveChange(ch.key)}
                    />
                  );
                })}
              </g>
            );
          })}
        </g>
      </svg>
      {center ? (
        <div
          className="pointer-events-none absolute inset-0 grid place-items-center text-center"
          style={{ padding: size - innerIn * 2 > 0 ? `${((size - innerIn * 2) / 2 / size) * 100 + 3}%` : 0 }}
        >
          {center}
        </div>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {activeKey && (activeChild || activeGroup)
          ? (describe?.(activeKey) ?? (activeChild ?? activeGroup)!.label)
          : ""}
      </span>
    </div>
  );
}
