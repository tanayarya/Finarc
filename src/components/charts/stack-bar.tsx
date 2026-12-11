"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export interface StackItem {
  key: string;
  label: string;
  value: number;
  color: string;
  striped?: boolean;
}

/**
 * A horizontal bar split into rounded segments. Segments grow in from the left
 * on entrance; hovering one dims the rest.
 */
export function StackBar({
  items,
  activeKey,
  onActiveChange,
  height = 12,
  delay = 0,
  className,
  label,
}: {
  items: StackItem[];
  activeKey?: string | null;
  onActiveChange?: (key: string | null) => void;
  height?: number;
  delay?: number;
  className?: string;
  label?: string;
}) {
  const reduce = useReducedMotion();
  const total = items.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const visible = items.filter((item) => item.value > 0);

  return (
    <div
      className={cn("flex w-full gap-[3px]", className)}
      style={{ height }}
      role={label ? "img" : undefined}
      aria-label={label}
      onPointerLeave={() => onActiveChange?.(null)}
    >
      {total > 0 ? (
        visible.map((item, i) => {
          const share = item.value / total;
          const dimmed = activeKey != null && activeKey !== item.key;
          return (
            <motion.div
              key={item.key}
              className={cn("h-full min-w-[6px] rounded-full", item.striped && "stripes")}
              style={{ backgroundColor: item.color, flexBasis: 0 }}
              initial={reduce ? false : { flexGrow: 0, opacity: 0 }}
              animate={{ flexGrow: share, opacity: dimmed ? 0.3 : 1, scaleY: activeKey === item.key ? 1.25 : 1 }}
              transition={{
                flexGrow: { type: "spring", stiffness: 120, damping: 20, delay: delay + i * 0.05 },
                opacity: { duration: 0.18 },
                scaleY: { type: "spring", stiffness: 500, damping: 30 },
              }}
              onPointerEnter={() => onActiveChange?.(item.key)}
            />
          );
        })
      ) : (
        <div className="h-full w-full rounded-full bg-muted" />
      )}
    </div>
  );
}
