"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { monotonePath } from "./geometry";

/**
 * A small trend line with a soft fill. Drawn in a fixed 100×32 box stretched
 * to the container, so it fades in rather than tracing the stroke.
 */
export function Sparkline({
  data,
  color = "hsl(var(--brand))",
  className,
  delay = 0,
  height = 36,
}: {
  data: number[];
  color?: string;
  className?: string;
  delay?: number;
  height?: number;
}) {
  const reduce = useReducedMotion();
  const id = React.useId().replace(/:/g, "");
  const W = 100;
  const H = 32;

  const { line, area } = React.useMemo(() => {
    if (data.length < 2) return { line: "", area: "" };
    const min = Math.min(...data);
    const max = Math.max(...data);
    const span = max - min || 1;
    const points = data.map((value, i) => ({
      x: (i / (data.length - 1)) * W,
      y: H - 3 - ((value - min) / span) * (H - 6),
    }));
    const path = monotonePath(points);
    return { line: path, area: `${path}L${W},${H}L0,${H}Z` };
  }, [data]);

  if (!line) return <div className={className} style={{ height }} aria-hidden />;

  return (
    <motion.svg
      aria-hidden
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className={className}
      style={{ height, width: "100%", overflow: "visible" }}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      <defs>
        <linearGradient id={`spark-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.28} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#spark-${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.75} vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
    </motion.svg>
  );
}
