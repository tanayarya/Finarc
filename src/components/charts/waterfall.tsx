"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

export interface WaterfallStep {
  key: string;
  label: string;
  /** A change for movement steps, or the level itself when `total` is set. */
  value: number;
  total?: boolean;
  /** Optional caption under the label (e.g. a formatted amount). */
  caption?: React.ReactNode;
  /** Overrides the gain/loss colour, for bridges where a step is neither. */
  color?: string;
}

/**
 * Opening level, the movements that changed it, and the closing level. Bars
 * float from the running total; dashed connectors carry the level across.
 */
export function Waterfall({
  steps,
  height = 200,
  invert = false,
  activeKey,
  onActiveChange,
  delay = 0,
  baseline = "fit",
  label,
}: {
  steps: WaterfallStep[];
  height?: number;
  /** For debts: increases are bad (red) and decreases good (green). */
  invert?: boolean;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  /** "fit" starts the axis just under the lowest level (marked with a break)
   * so small movements stay visible next to large totals. */
  baseline?: "zero" | "fit";
  label: string;
}) {
  const reduce = useReducedMotion();
  const [ref, size] = useElementSize<HTMLDivElement>();

  const bars = React.useMemo(() => {
    let running = 0;
    return steps.map((step) => {
      if (step.total) {
        running = step.value;
        return { step, from: 0, to: step.value };
      }
      const from = running;
      running += step.value;
      return { step, from, to: running };
    });
  }, [steps]);

  const levels = bars.flatMap((b) => (b.step.total ? [b.to] : [b.from, b.to]));
  const rawMax = Math.max(...levels, -Infinity);
  const rawMin = Math.min(...levels, Infinity);
  const spread = rawMax - rawMin || Math.abs(rawMax) * 0.1 || 1;
  const truncated = baseline === "fit" && rawMin > 0 && rawMin - spread * 0.6 > 0;
  const max = truncated ? rawMax + spread * 0.06 : Math.max(0, rawMax);
  const min = truncated ? rawMin - spread * 0.6 : Math.min(0, rawMin);
  const base = truncated ? min : 0;
  const span = max - min || 1;
  const pad = 10;
  const plot = height - pad * 2;
  const y = (v: number) => pad + ((max - v) / span) * plot;

  const n = steps.length;
  const slot = n > 0 ? size.width / n : 0;
  const barWidth = Math.max(10, Math.min(56, slot * 0.56));
  const xFor = (i: number) => i * slot + (slot - barWidth) / 2;

  const colorFor = (step: WaterfallStep) => {
    if (step.color) return step.color;
    if (step.total) return "hsl(var(--foreground) / 0.82)";
    const up = step.value >= 0;
    const good = invert ? !up : up;
    return good ? "hsl(var(--positive-fill))" : "hsl(var(--negative-fill))";
  };

  return (
    <div className="w-full">
      <div ref={ref} className="relative w-full" style={{ height }} onPointerLeave={() => onActiveChange?.(null)}>
        {size.width > 0 ? (
          <svg width={size.width} height={height} role="img" aria-label={label} className="overflow-visible">
            {/* Zero line when the levels cross it. */}
            {min < 0 ? (
              <line x1={0} x2={size.width} y1={y(0)} y2={y(0)} stroke="hsl(var(--border))" strokeWidth={1} />
            ) : null}

            {bars.map((bar, i) => {
              const from = bar.step.total ? base : bar.from;
              const top = y(Math.max(from, bar.to));
              const h = Math.max(2, Math.abs(y(from) - y(bar.to)));
              const dimmed = activeKey != null && activeKey !== bar.step.key;
              const next = bars[i + 1];
              return (
                <g key={bar.step.key}>
                  {/* Hover band for the whole column. */}
                  <rect
                    x={i * slot}
                    y={0}
                    width={slot}
                    height={height}
                    fill={activeKey === bar.step.key ? "hsl(var(--muted))" : "transparent"}
                    rx={10}
                    onPointerEnter={() => onActiveChange?.(bar.step.key)}
                  />
                  <motion.rect
                    x={xFor(i)}
                    width={barWidth}
                    rx={Math.min(8, barWidth / 4)}
                    fill={colorFor(bar.step)}
                    pointerEvents="none"
                    initial={reduce ? false : { attrY: y(from), height: 0, opacity: 0 }}
                    animate={{ attrY: top, height: h, opacity: dimmed ? 0.35 : 1 }}
                    transition={{
                      attrY: { type: "spring", stiffness: 120, damping: 24, delay: delay + i * 0.07 },
                      height: { type: "spring", stiffness: 120, damping: 24, delay: delay + i * 0.07 },
                      opacity: { duration: 0.2 },
                    }}
                  />
                  {/* Axis break: this bar does not start at zero. */}
                  {truncated && bar.step.total ? (
                    <g pointerEvents="none" stroke="hsl(var(--card))" strokeWidth={2.5}>
                      <line
                        x1={xFor(i) - 2}
                        x2={xFor(i) + barWidth + 2}
                        y1={height - pad - 10}
                        y2={height - pad - 16}
                      />
                      <line x1={xFor(i) - 2} x2={xFor(i) + barWidth + 2} y1={height - pad - 4} y2={height - pad - 10} />
                    </g>
                  ) : null}
                  {next ? (
                    <motion.line
                      x1={xFor(i) + barWidth}
                      x2={xFor(i + 1)}
                      y1={y(bar.to)}
                      y2={y(bar.to)}
                      stroke="hsl(var(--muted-foreground) / 0.5)"
                      strokeWidth={1}
                      strokeDasharray="3 3"
                      pointerEvents="none"
                      initial={reduce ? false : { opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: delay + (i + 1) * 0.07 + 0.15 }}
                    />
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}
      </div>
      <div className="mt-2 grid" style={{ gridTemplateColumns: `repeat(${Math.max(1, n)}, minmax(0, 1fr))` }}>
        {steps.map((step) => (
          <div
            key={step.key}
            className={cn(
              "min-w-0 px-0.5 text-center transition-opacity",
              activeKey != null && activeKey !== step.key && "opacity-50",
            )}
            onPointerEnter={() => onActiveChange?.(step.key)}
          >
            <p className="truncate text-[10px] text-muted-foreground @[480px]:text-[11px]">{step.label}</p>
            {step.caption ? (
              <p className="tabular truncate text-[10px] font-semibold @[480px]:text-xs">{step.caption}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
