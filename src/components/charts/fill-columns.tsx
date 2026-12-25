"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface FillColumn {
  key: string;
  label: string;
  /** Share of the limit used; above 1 spills over the top. */
  value: number;
  color: string;
  /** Kept at full strength so it stands out; the rest sit back. */
  strong?: boolean;
  /** Read out for the whole column. */
  description: string;
}

/** The most a column may stand above its limit, as a share of the limit. */
const MAX_SPILL = 0.3;

/**
 * One container per item that fills towards its limit: a full column is a used-up
 * limit, and anything past it stands on top as a separate block.
 */
export function FillColumns({
  items,
  selected,
  onSelect,
  delay = 0,
  label,
  className,
}: {
  items: FillColumn[];
  selected: string | null;
  onSelect: (key: string) => void;
  delay?: number;
  label: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const spill = Math.min(MAX_SPILL, Math.max(0, ...items.map((i) => i.value - 1)));

  return (
    <ul
      aria-label={label}
      className={cn("grid grid-cols-[repeat(auto-fill,minmax(64px,1fr))] gap-x-1.5 gap-y-4 @3xl:flex @3xl:flex-wrap", className)}
    >
      {items.map((item, i) => {
        const on = item.key === selected;
        const over = Math.min(MAX_SPILL, Math.max(0, item.value - 1));
        const enter = { type: "spring" as const, stiffness: 90, damping: 20, delay: delay + Math.min(i, 12) * 0.035 };
        return (
          <li key={item.key} className="min-w-0 @3xl:max-w-[104px] @3xl:flex-[1_1_68px]">
            <button
              type="button"
              aria-pressed={on}
              aria-label={item.description}
              onClick={() => onSelect(item.key)}
              onPointerEnter={(e) => {
                if (e.pointerType === "mouse") onSelect(item.key);
              }}
              onFocus={() => onSelect(item.key)}
              className="group flex w-full flex-col items-center rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className="relative block w-full max-w-[60px] [--h:104px] @3xl:[--h:176px]"
                style={{ height: `calc(var(--h) * ${1 + spill})` }}
                aria-hidden
              >
                {over > 0 ? (
                  <motion.span
                    className="absolute inset-x-0 rounded-[10px]"
                    style={{
                      bottom: "calc(var(--h) + 3px)",
                      height: `max(6px, calc(var(--h) * ${over} - 3px))`,
                      background: item.color,
                    }}
                    initial={reduce ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...enter, delay: enter.delay + 0.35 }}
                  />
                ) : null}
                <span
                  className={cn(
                    "absolute inset-x-0 bottom-0 overflow-hidden rounded-[14px] transition-colors duration-200",
                    on ? "bg-foreground/[0.12]" : "bg-muted",
                  )}
                  style={{ height: "var(--h)" }}
                >
                  <motion.span
                    className="absolute inset-x-0 bottom-0 rounded-[10px]"
                    style={{ background: item.color }}
                    initial={reduce ? false : { height: "0%" }}
                    animate={{ height: `${Math.min(1, Math.max(0, item.value)) * 100}%`, opacity: on || item.strong ? 1 : 0.38 }}
                    transition={{ height: enter, opacity: { duration: 0.2 } }}
                  />
                </span>
              </span>
              <span
                className={cn(
                  "mt-2 w-full truncate text-center text-[11px] leading-tight transition-colors duration-200 @3xl:text-xs",
                  on ? "font-semibold text-foreground" : "text-muted-foreground group-hover:text-foreground",
                )}
              >
                {item.label}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
