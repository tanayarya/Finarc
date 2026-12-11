"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

export type EmptyArt = "list" | "chart" | "cards" | "none";

interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  /** The one primary next step. */
  action?: React.ReactNode;
  /** An optional quieter alternative shown beside the action. */
  secondaryAction?: React.ReactNode;
  /** Short "how it works" chips under the copy. */
  hints?: Array<{ icon?: React.ReactNode; label: React.ReactNode }>;
  /** A ghost preview of what will appear here once there is data. */
  art?: EmptyArt;
  size?: "default" | "compact";
  /** Drop the card frame when the empty state already sits inside a card. */
  bare?: boolean;
}

/**
 * One empty-state pattern for the whole app: a ghost preview of the content
 * to come, a plain-language title, one primary action and optional hints.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  hints,
  art = "list",
  size = "default",
  bare = false,
  className,
  ...props
}: EmptyStateProps) {
  const reduce = useReducedMotion();
  const compact = size === "compact";

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden text-center",
        !bare && "rounded-card bg-card",
        compact ? "px-5 py-8" : "px-6 py-12 md:py-14",
        className,
      )}
      {...props}
    >
      {art !== "none" ? (
        <GhostArt art={art} icon={icon ?? <Inbox />} compact={compact} reduce={!!reduce} />
      ) : icon ? (
        <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand [&_svg]:h-5 [&_svg]:w-5">
          {icon}
        </span>
      ) : null}

      <motion.div
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26, delay: 0.12 }}
        className="flex flex-col items-center"
      >
        <p className={cn("font-semibold tracking-[-0.01em]", compact ? "text-sm" : "text-base")}>{title}</p>
        {description ? (
          <p className={cn("mt-1.5 max-w-sm text-muted-foreground", compact ? "text-xs" : "text-sm")}>{description}</p>
        ) : null}

        {hints && hints.length > 0 ? (
          <ul className="mt-4 flex flex-wrap justify-center gap-2">
            {hints.map((hint, i) => (
              <li
                key={i}
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground [&_svg]:h-3.5 [&_svg]:w-3.5"
              >
                {hint.icon}
                {hint.label}
              </li>
            ))}
          </ul>
        ) : null}

        {action || secondaryAction ? (
          <div className={cn("flex flex-wrap items-center justify-center gap-2", compact ? "mt-4" : "mt-6")}>
            {action}
            {secondaryAction}
          </div>
        ) : null}
      </motion.div>
    </div>
  );
}

/* ── Ghost previews ─────────────────────────────────────────────────────── */

function GhostArt({
  art,
  icon,
  compact,
  reduce,
}: {
  art: Exclude<EmptyArt, "none">;
  icon: React.ReactNode;
  compact: boolean;
  reduce: boolean;
}) {
  const enter = (i: number) => ({
    initial: reduce ? false : ({ opacity: 0, y: 10 } as const),
    animate: { opacity: 1, y: 0 },
    transition: { type: "spring" as const, stiffness: 300, damping: 26, delay: i * 0.06 },
  });

  return (
    <div aria-hidden className={cn("relative mb-5", compact ? "h-[84px] w-[160px] scale-90" : "h-[92px] w-[176px]")}>
      {art === "list" ? (
        <div className="absolute inset-x-0 top-0 flex flex-col gap-1.5">
          {[0.55, 1, 0.55].map((opacity, i) => (
            <motion.div
              key={i}
              {...enter(i)}
              style={{ opacity }}
              className={cn(
                "flex items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-1.5",
                i === 1 ? "mx-0" : "mx-4",
              )}
            >
              <span className="h-3.5 w-3.5 shrink-0 rounded-full bg-muted" />
              <span className="h-1.5 flex-1 rounded-full bg-muted" />
              <span className="h-1.5 w-8 rounded-full bg-muted" />
            </motion.div>
          ))}
        </div>
      ) : null}

      {art === "chart" ? (
        <div className="absolute inset-x-2 bottom-2 top-1 flex items-end gap-1.5 border-b border-dashed border-border pb-px">
          {[38, 62, 46, 80, 54, 70, 30].map((h, i) => (
            <motion.span
              key={i}
              className="flex-1 rounded-t-md bg-muted"
              initial={reduce ? false : { height: 0 }}
              animate={{ height: `${h}%` }}
              transition={{ type: "spring", stiffness: 220, damping: 22, delay: 0.05 + i * 0.04 }}
            />
          ))}
        </div>
      ) : null}

      {art === "cards" ? (
        <>
          <motion.div
            {...enter(0)}
            className="absolute left-3 top-2 h-[64px] w-[104px] -rotate-6 rounded-xl border border-border bg-card"
          >
            <span className="absolute left-2.5 top-2.5 h-2.5 w-4 rounded-sm bg-muted" />
            <span className="absolute bottom-2.5 left-2.5 h-1.5 w-12 rounded-full bg-muted" />
          </motion.div>
          <motion.div
            {...enter(1)}
            className="absolute right-3 top-4 h-[64px] w-[104px] rotate-3 rounded-xl border border-border bg-card"
          >
            <span className="absolute left-2.5 top-2.5 h-2.5 w-4 rounded-sm bg-muted" />
            <span className="absolute bottom-2.5 left-2.5 h-1.5 w-14 rounded-full bg-muted" />
          </motion.div>
        </>
      ) : null}

      {/* The subject icon sits in front of its ghost preview. */}
      <div className="absolute inset-x-0 -bottom-2 flex justify-center">
        <motion.span
          className="grid h-11 w-11 place-items-center rounded-2xl border border-border bg-card text-brand [&_svg]:h-5 [&_svg]:w-5"
          initial={reduce ? false : { opacity: 0, scale: 0.6 }}
          animate={reduce ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1, y: [0, -3, 0] }}
          transition={
            reduce
              ? undefined
              : {
                  opacity: { duration: 0.2, delay: 0.2 },
                  scale: { type: "spring", stiffness: 420, damping: 18, delay: 0.2 },
                  y: { duration: 3.2, repeat: Infinity, ease: "easeInOut", delay: 0.8 },
                }
          }
        >
          {icon}
        </motion.span>
      </div>
    </div>
  );
}
