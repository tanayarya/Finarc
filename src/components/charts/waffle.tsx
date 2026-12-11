"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface WaffleItem {
  key: string;
  label: string;
  value: number;
  color: string;
}

/**
 * Splits 100 squares between the items by their share, using the largest
 * remainder so the counts always add up to exactly 100.
 */
export function waffleCounts(items: WaffleItem[], cells = 100) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  if (total <= 0) return items.map(() => 0);
  const raw = items.map((i) => (Math.max(0, i.value) / total) * cells);
  const counts = raw.map(Math.floor);
  let left = cells - counts.reduce((s, c) => s + c, 0);
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (left <= 0) break;
    counts[i] += 1;
    left -= 1;
  }
  return counts;
}

/**
 * A unit chart: a 10 × 10 grid where each square stands for one part in a
 * hundred. Easier to read than a pie when one share dwarfs the rest, because
 * the small shares still get whole, countable squares.
 */
export function Waffle({
  items,
  activeKey,
  onActiveChange,
  delay = 0,
  className,
  label,
}: {
  items: WaffleItem[];
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  className?: string;
  label: string;
}) {
  const reduce = useReducedMotion();
  const counts = waffleCounts(items);
  const cells: Array<{ item: WaffleItem | null }> = [];
  items.forEach((item, i) => {
    for (let c = 0; c < counts[i]; c++) cells.push({ item });
  });
  while (cells.length < 100) cells.push({ item: null });

  const summary = items.map((item, i) => `${item.label} ${counts[i]}`).join(", ");

  return (
    <div
      role="img"
      aria-label={`${label}: ${summary} of 100`}
      className={cn("grid grid-cols-10 gap-[3px]", className)}
      onPointerLeave={() => onActiveChange?.(null)}
    >
      {cells.map((cell, i) => {
        const dim = activeKey != null && cell.item?.key !== activeKey;
        // Fill column by column from the bottom left, like a glass filling up.
        const col = Math.floor(i / 10);
        const row = 9 - (i % 10);
        return (
          <motion.span
            key={i}
            aria-hidden
            onPointerEnter={() => cell.item && onActiveChange?.(cell.item.key)}
            className="aspect-square rounded-[3px] transition-opacity duration-150"
            style={{
              gridColumn: col + 1,
              gridRow: row + 1,
              background: cell.item ? cell.item.color : "hsl(var(--muted))",
              opacity: dim ? 0.22 : 1,
            }}
            initial={reduce ? false : { scale: 0.2, opacity: 0 }}
            animate={{ scale: 1, opacity: dim ? 0.22 : 1 }}
            transition={{
              scale: { type: "spring", stiffness: 420, damping: 26, delay: delay + i * 0.006 },
              opacity: { duration: 0.2, delay: reduce ? 0 : delay + i * 0.006 },
            }}
          />
        );
      })}
    </div>
  );
}
