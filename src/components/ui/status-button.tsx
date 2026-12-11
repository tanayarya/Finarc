"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ButtonStatus = "idle" | "pending" | "success";

export interface StatusButtonProps extends ButtonProps {
  status: ButtonStatus;
  pendingLabel?: React.ReactNode;
  successLabel?: React.ReactNode;
}

/**
 * A button that morphs through idle → spinner → check. Every label shares one
 * grid cell, so the button keeps the width of its longest label and never
 * jumps while it changes.
 */
export const StatusButton = React.forwardRef<HTMLButtonElement, StatusButtonProps>(
  ({ status, children, pendingLabel = "Saving…", successLabel = "Saved", className, disabled, ...props }, ref) => {
    const reduce = useReducedMotion();
    const labels: Record<ButtonStatus, React.ReactNode> = {
      idle: children,
      pending: (
        <>
          <Spinner />
          {pendingLabel}
        </>
      ),
      success: (
        <>
          <AnimatedCheck />
          {successLabel}
        </>
      ),
    };

    return (
      <>
        <Button
          ref={ref}
          disabled={disabled || status !== "idle"}
          aria-busy={status === "pending" || undefined}
          className={cn(
            "relative overflow-hidden",
            status !== "idle" && "disabled:opacity-100",
            status === "success" &&
              "bg-positive-fill text-white shadow-[0_0_0_4px_hsl(var(--positive-fill)/0.18)] hover:bg-positive-fill",
            className
          )}
          {...props}
        >
          <span className="grid place-items-center">
            {(Object.keys(labels) as ButtonStatus[]).map((key) => (
              <span key={key} aria-hidden className="invisible col-start-1 row-start-1 inline-flex items-center gap-2">
                {labels[key]}
              </span>
            ))}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={status}
                className="col-start-1 row-start-1 inline-flex items-center gap-2"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, filter: "blur(4px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: -14, filter: "blur(4px)" }}
                transition={{ type: "spring", stiffness: 520, damping: 34 }}
              >
                {labels[status]}
              </motion.span>
            </AnimatePresence>
          </span>
        </Button>
        <span className="sr-only" aria-live="polite">
          {status === "success" ? successLabel : ""}
        </span>
      </>
    );
  }
);
StatusButton.displayName = "StatusButton";

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function AnimatedCheck() {
  return (
    <motion.svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      aria-hidden
      initial={{ scale: 0.4, rotate: -20 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 600, damping: 18 }}
    >
      <motion.path
        d="M5 12.5l4.2 4.2L19 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: 0.05 }}
      />
    </motion.svg>
  );
}
