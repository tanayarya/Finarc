"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

export interface TreemapItem {
  key: string;
  label: string;
  value: number;
  color: string;
  /** Second line inside the tile (e.g. a formatted amount). */
  caption?: React.ReactNode;
  href?: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Squarified treemap layout (Bruls, Huizing & van Wijk): keeps tiles close to square. */
function squarify(values: number[], bounds: Rect): Rect[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  if (total <= 0 || bounds.w <= 0 || bounds.h <= 0) return values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const scale = (bounds.w * bounds.h) / total;
  const areas = values.map((v) => v * scale);
  const rects: Rect[] = [];
  let free = { ...bounds };
  let row: number[] = [];

  const worst = (items: number[], side: number) => {
    const sum = items.reduce((s, v) => s + v, 0);
    const max = Math.max(...items);
    const min = Math.min(...items);
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };

  const place = (items: number[]) => {
    const sum = items.reduce((s, v) => s + v, 0);
    if (free.w >= free.h) {
      // Column along the left edge.
      const width = sum / free.h;
      let y = free.y;
      for (const a of items) {
        const h = a / width;
        rects.push({ x: free.x, y, w: width, h });
        y += h;
      }
      free = { x: free.x + width, y: free.y, w: free.w - width, h: free.h };
    } else {
      // Row along the top edge.
      const height = sum / free.w;
      let x = free.x;
      for (const a of items) {
        const w = a / height;
        rects.push({ x, y: free.y, w, h: height });
        x += w;
      }
      free = { x: free.x, y: free.y + height, w: free.w, h: free.h - height };
    }
  };

  let i = 0;
  while (i < areas.length) {
    const side = Math.min(free.w, free.h);
    const next = areas[i];
    if (row.length === 0 || worst([...row, next], side) <= worst(row, side)) {
      row.push(next);
      i += 1;
    } else {
      place(row);
      row = [];
    }
  }
  if (row.length) place(row);
  return rects;
}

/**
 * Tiles sized by value. Hovering or focusing a tile dims the rest; tiles with
 * an `href` navigate on click.
 */
export function Treemap({
  items,
  height = 240,
  gap = 4,
  activeKey,
  onActiveChange,
  delay = 0,
  label,
  className,
}: {
  items: TreemapItem[];
  height?: number;
  gap?: number;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const sorted = React.useMemo(() => items.filter((item) => item.value > 0).sort((a, b) => b.value - a.value), [items]);
  const rects = React.useMemo(
    () =>
      squarify(
        sorted.map((item) => item.value),
        { x: 0, y: 0, w: size.width, h: height },
      ),
    [sorted, size.width, height],
  );

  return (
    <div
      ref={ref}
      role="list"
      aria-label={label}
      className={cn("relative w-full", className)}
      style={{ height }}
      onPointerLeave={() => onActiveChange?.(null)}
    >
      {size.width > 0
        ? sorted.map((item, i) => {
            const r = rects[i];
            const w = Math.max(0, r.w - gap);
            const h = Math.max(0, r.h - gap);
            const roomy = w >= 96 && h >= 52;
            const tiny = w < 28 || h < 22;
            const dimmed = activeKey != null && activeKey !== item.key;
            const body = (
              <>
                <span
                  aria-hidden
                  className="absolute inset-0 rounded-[inherit] transition-opacity duration-200"
                  style={{ background: item.color, opacity: dimmed ? 0.28 : activeKey === item.key ? 1 : 0.88 }}
                />
                {!tiny ? (
                  <span className="relative flex h-full min-w-0 flex-col justify-between p-2.5 text-left text-white">
                    <span className={cn("truncate font-medium leading-tight", roomy ? "text-xs" : "text-[10px]")}>
                      {item.label}
                    </span>
                    {roomy && item.caption ? (
                      <span className="tabular truncate text-sm font-semibold leading-tight">{item.caption}</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="sr-only">{item.label}</span>
                )}
              </>
            );
            const tileClass =
              "absolute block overflow-hidden rounded-xl outline-none transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.98]";
            const common = {
              onPointerEnter: () => onActiveChange?.(item.key),
              onFocus: () => onActiveChange?.(item.key),
              onBlur: () => onActiveChange?.(null),
            };
            return (
              <motion.div
                key={item.key}
                role="listitem"
                className="absolute"
                initial={reduce ? false : { opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1, left: r.x, top: r.y, width: w, height: h }}
                transition={{
                  opacity: { duration: 0.25, delay: delay + i * 0.035 },
                  scale: { type: "spring", stiffness: 260, damping: 24, delay: delay + i * 0.035 },
                  default: { type: "spring", stiffness: 260, damping: 30 },
                }}
                style={{ left: r.x, top: r.y, width: w, height: h }}
              >
                {item.href ? (
                  <Link href={item.href} className={cn(tileClass, "inset-0")} {...common}>
                    {body}
                  </Link>
                ) : (
                  <div tabIndex={0} className={cn(tileClass, "inset-0")} {...common}>
                    {body}
                  </div>
                )}
              </motion.div>
            );
          })
        : null}
    </div>
  );
}
