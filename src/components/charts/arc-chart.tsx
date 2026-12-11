"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { arcPath } from "./geometry";

export interface ArcSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

/**
 * Segmented arc: a half gauge (`sweep` 180) or a full donut (`sweep` 360).
 * Segments have rounded ends and even gaps; hovering one lifts it and dims
 * the rest. Put the readout in `children`; it is laid over the centre.
 */
export function ArcChart({
  segments,
  sweep = 180,
  thickness = 16,
  gap = 3,
  activeKey,
  onActiveChange,
  delay = 0,
  className,
  children,
  label,
}: {
  segments: ArcSegment[];
  sweep?: 180 | 360;
  thickness?: number;
  /** Gap between segments, in degrees. */
  gap?: number;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  className?: string;
  children?: React.ReactNode;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const semi = sweep === 180;
  const r = 100;
  const pad = thickness / 2 + 4;
  const width = (r + pad) * 2;
  const height = semi ? r + pad + thickness / 2 + 2 : width;
  const cx = width / 2;
  const cy = r + pad;
  const start = semi ? 180 : -90;
  const cap = ((thickness / 2) / r) * (180 / Math.PI);

  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const visible = segments.filter((s) => s.value > 0);
  const gaps = sweep === 360 ? visible.length : Math.max(0, visible.length - 1);
  const usable = Math.max(0, sweep - gap * (visible.length > 1 ? gaps : 0));

  let cursor = start;
  const arcs = visible.map((segment) => {
    const span = total > 0 ? (segment.value / total) * usable : 0;
    const a0 = cursor;
    const a1 = cursor + span;
    cursor = a1 + gap;
    const mid = (a0 + a1) / 2;
    // Round caps are drawn inside the segment's own span.
    const s0 = span > cap * 2 ? a0 + cap : mid - 0.01;
    const s1 = span > cap * 2 ? a1 - cap : mid + 0.01;
    return { segment, d: arcPath(cx, cy, r, s0, s1) };
  });

  // Entrance timing applies until every segment has drawn in; hover is instant after.
  const [landed, setLanded] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setLanded(true), (delay + arcs.length * 0.08 + 0.4) * 1000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trackStart = semi ? start + cap : 0;
  const trackEnd = semi ? start + sweep - cap : 359.99;

  return (
    <div className={cn("relative mx-auto w-full", className)} style={{ aspectRatio: `${width} / ${height}` }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0 h-full w-full overflow-visible"
        role={label ? "img" : undefined}
        aria-label={label}
        onPointerLeave={() => onActiveChange?.(null)}
      >
        <path
          d={arcPath(cx, cy, r, trackStart, trackEnd)}
          fill="none"
          stroke="hsl(var(--muted))"
          strokeWidth={thickness}
          strokeLinecap="round"
        />
        {arcs.map(({ segment, d }, i) => {
          const active = activeKey === segment.key;
          const dimmed = activeKey != null && !active;
          return (
            <motion.path
              key={segment.key}
              d={d}
              fill="none"
              stroke={segment.color}
              strokeLinecap="round"
              initial={reduce ? false : { pathLength: 0, opacity: 0 }}
              animate={{
                pathLength: 1,
                opacity: dimmed ? 0.28 : 1,
                strokeWidth: active ? thickness + 5 : thickness,
              }}
              transition={{
                pathLength: { duration: 0.7, delay: delay + i * 0.08, ease: [0.22, 1, 0.36, 1] },
                opacity: { duration: 0.2, delay: landed ? 0 : delay + i * 0.08 },
                strokeWidth: { type: "spring", stiffness: 500, damping: 30 },
              }}
              onPointerEnter={() => onActiveChange?.(segment.key)}
              style={{ cursor: onActiveChange ? "pointer" : undefined }}
            />
          );
        })}
      </svg>
      {children ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 flex flex-col items-center text-center",
            semi ? "bottom-0" : "inset-y-0 justify-center"
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
