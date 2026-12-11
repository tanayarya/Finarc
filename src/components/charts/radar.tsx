"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { polar, round } from "./geometry";

export interface RadarAxis {
  key: string;
  label: string;
  /** 1 = the reference ring (e.g. 100% of a budget). */
  value: number;
  color: string;
  description: string;
}

/**
 * A radar (spider) chart around a reference ring at 1.0: values inside it are
 * under, spikes past it are over. Rotate through axes with the arrow keys or
 * point at a sector; the parent owns the readout through activeKey.
 */
export function Radar({
  axes,
  size = 260,
  max: maxProp,
  color = "hsl(var(--brand))",
  activeKey,
  onActiveChange,
  delay = 0,
  label,
}: {
  axes: RadarAxis[];
  size?: number;
  /** Outer edge of the chart; defaults to fit the largest value (at least 1.25). */
  max?: number;
  color?: string;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const n = axes.length;
  const max = maxProp ?? Math.min(2, Math.max(1.25, ...axes.map((a) => a.value)));
  const labelPad = 34;
  /** Room either side for left/right labels; the whole chart scales down to fit narrow boxes. */
  const sidePad = 44;
  const r = size / 2 - labelPad;
  const c = size / 2;
  const width = size + sidePad * 2;
  const at = (i: number, v: number) => polar(c, c, (Math.min(v, max) / max) * r, angleFor(i));
  /** Axis i, clockwise from 12 o'clock (polar() puts 0° at 3 o'clock). */
  function angleFor(i: number) {
    return (360 / n) * i - 90;
  }

  const ring = (v: number) =>
    axes
      .map((_, i) => at(i, v))
      .map((p, i) => `${i === 0 ? "M" : "L"} ${round(p.x)} ${round(p.y)}`)
      .join(" ") + " Z";
  const shape = axes
    .map((a, i) => at(i, Math.max(0.04, a.value)))
    .map((p, i) => `${i === 0 ? "M" : "L"} ${round(p.x)} ${round(p.y)}`)
    .join(" ")
    .concat(" Z");

  const activeIndex = axes.findIndex((a) => a.key === activeKey);

  const indexFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    if (Math.hypot(dx, dy) < 8) return null;
    // 0° at 12 o'clock, clockwise, matching polar().
    const deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const norm = (deg + 360) % 360;
    return Math.round(norm / (360 / n)) % n;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!n) return;
    const current = activeIndex >= 0 ? activeIndex : -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      onActiveChange?.(axes[(current + 1) % n].key);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      onActiveChange?.(axes[(current - 1 + n) % n].key);
    } else if (e.key === "Escape") {
      onActiveChange?.(null);
    }
  };

  return (
    <div
      className="relative mx-auto rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ width, maxWidth: "100%", aspectRatio: `${width} / ${size}` }}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Use the arrow keys to read each budget.`}
      onKeyDown={onKeyDown}
      onPointerMove={(e) => {
        const i = indexFromPointer(e);
        onActiveChange?.(i == null ? null : axes[i].key);
      }}
      onPointerLeave={() => onActiveChange?.(null)}
      onBlur={() => onActiveChange?.(null)}
    >
      <svg viewBox={`${-sidePad} 0 ${width} ${size}`} className="h-full w-full overflow-visible" aria-hidden>
        {/* Rings */}
        {[0.5, 1, ...(max > 1.5 ? [1.5] : [])].map((v) => (
          <path
            key={v}
            d={ring(v)}
            fill={v === 1 ? "hsl(var(--muted) / 0.6)" : "none"}
            stroke={v === 1 ? "hsl(var(--foreground) / 0.4)" : "hsl(var(--border))"}
            strokeWidth={v === 1 ? 1.25 : 1}
            strokeDasharray={v === 1 ? "5 4" : undefined}
          />
        ))}
        <path d={ring(max)} fill="none" stroke="hsl(var(--border))" />
        {/* Spokes */}
        {axes.map((a, i) => {
          const end = at(i, max);
          return (
            <line
              key={a.key}
              x1={c}
              y1={c}
              x2={end.x}
              y2={end.y}
              stroke={i === activeIndex ? "hsl(var(--foreground) / 0.45)" : "hsl(var(--border))"}
            />
          );
        })}

        <motion.path
          d={shape}
          fill={color}
          fillOpacity={0.16}
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          style={{ transformOrigin: `${c}px ${c}px` }}
          initial={reduce ? false : { scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 120, damping: 18, delay }}
        />

        {axes.map((a, i) => {
          const p = at(i, Math.max(0.04, a.value));
          const isActive = i === activeIndex;
          return (
            <motion.circle
              key={a.key}
              cx={p.x}
              cy={p.y}
              fill={a.color}
              stroke="hsl(var(--card))"
              strokeWidth={2}
              initial={reduce ? false : { r: 0 }}
              animate={{ r: isActive ? 6 : 4.5 }}
              transition={{ type: "spring", stiffness: 400, damping: 22, delay: isActive ? 0 : delay + 0.3 + i * 0.04 }}
            />
          );
        })}

        {axes.map((a, i) => {
          const p = polar(c, c, r + 12, angleFor(i));
          const anchor = Math.abs(p.x - c) < 6 ? "middle" : p.x > c ? "start" : "end";
          const text = a.label.length > 11 ? `${a.label.slice(0, 10)}…` : a.label;
          return (
            <text
              key={a.key}
              x={p.x}
              y={p.y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className={i === activeIndex ? "fill-foreground font-semibold" : "fill-muted-foreground"}
              style={{ fontSize: 10.5 }}
            >
              {text}
            </text>
          );
        })}
      </svg>
      <span className="sr-only" aria-live="polite">
        {activeIndex >= 0 ? axes[activeIndex].description : ""}
      </span>
    </div>
  );
}
