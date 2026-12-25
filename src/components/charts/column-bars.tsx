"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface ColumnItem {
  key: string;
  label: string;
  value: number;
  /** Read out for screen readers and keyboard users. */
  description: string;
}

/**
 * Rounded columns on a shared scale with the tallest one highlighted. Each
 * column is focusable (roving tabindex, arrow keys); hover or focus reports
 * the active key so the parent can show a readout.
 */
export function ColumnBars({
  items,
  height = 160,
  color = "hsl(var(--brand))",
  activeKey,
  onActiveChange,
  delay = 0,
  label,
}: {
  items: ColumnItem[];
  height?: number;
  color?: string;
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const max = Math.max(0, ...items.map((i) => i.value));
  const peak = max > 0 ? items.findIndex((i) => i.value === max) : -1;
  const [focusIndex, setFocusIndex] = React.useState(Math.max(0, peak));

  const move = (from: number, to: number) => {
    const next = Math.max(0, Math.min(items.length - 1, to));
    if (next === from) return;
    setFocusIndex(next);
    refs.current[next]?.focus();
  };

  return (
    <div role="group" aria-label={label} className="w-full" onPointerLeave={() => onActiveChange?.(null)}>
      <div className="flex items-end gap-1.5 sm:gap-2" style={{ height }}>
        {items.map((item, i) => {
          const share = max > 0 ? item.value / max : 0;
          const isActive = activeKey === item.key;
          const dimmed = activeKey != null && !isActive;
          const highlighted = activeKey == null ? i === peak : isActive;
          return (
            <button
              key={item.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              tabIndex={i === focusIndex ? 0 : -1}
              aria-label={item.description}
              onPointerEnter={() => onActiveChange?.(item.key)}
              onFocus={() => {
                setFocusIndex(i);
                onActiveChange?.(item.key);
              }}
              onBlur={() => onActiveChange?.(null)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  move(i, i + 1);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  move(i, i - 1);
                } else if (e.key === "Home") {
                  e.preventDefault();
                  move(i, 0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  move(i, items.length - 1);
                }
              }}
              className="group relative flex h-full min-w-0 flex-1 flex-col justify-end rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {/* Track */}
              <span className="absolute inset-x-0 bottom-0 top-0 rounded-xl bg-muted/60 opacity-0 transition-opacity group-hover:opacity-100" />
              <motion.span
                className="relative block w-full rounded-xl"
                style={{ background: color }}
                initial={reduce ? false : { height: 0 }}
                animate={{
                  height: `${Math.max(item.value > 0 ? 4 : 2, share * 100)}%`,
                  opacity: dimmed ? 0.35 : highlighted ? 1 : 0.45,
                }}
                transition={{
                  height: { type: "spring", stiffness: 160, damping: 26, delay: delay + i * 0.04 },
                  opacity: { duration: 0.2 },
                }}
              />
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 sm:gap-2" aria-hidden>
        {items.map((item, i) => (
          <span
            key={item.key}
            className={cn(
              "min-w-0 flex-1 truncate text-center text-[11px]",
              (activeKey ? activeKey === item.key : i === peak)
                ? "font-semibold text-foreground"
                : "text-muted-foreground",
            )}
          >
            {items.length > 9 && /^[A-Z][a-z]{2}$/.test(item.label) ? (
              // A full year of month names doesn't fit on a phone.
              <>
                <span className="@md:hidden">{item.label[0]}</span>
                <span className="hidden @md:inline">{item.label}</span>
              </>
            ) : (
              item.label
            )}
          </span>
        ))}
      </div>
    </div>
  );
}
