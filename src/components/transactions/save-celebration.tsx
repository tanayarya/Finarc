"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useIsomorphicLayoutEffect } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

const BURST = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
const BURST_COLORS = [
  "hsl(var(--positive-fill))",
  "hsl(var(--brand))",
  "hsl(var(--viz-4))",
  "hsl(var(--viz-3))",
  "hsl(var(--viz-5))",
];

/**
 * The moment after a save: the open dialog dims, a check pops in with a
 * small burst of dots, and the amount settles in. It covers whatever part of
 * the dialog is in view, even when the dialog is scrolled.
 */
export function SaveCelebration({
  show,
  title,
  amount,
  amountClassName,
  detail,
}: {
  show: boolean;
  title: string;
  amount: string;
  amountClassName?: string;
  detail?: string;
}) {
  const reduce = useReducedMotion();
  const anchor = React.useRef<HTMLSpanElement>(null);
  const [box, setBox] = React.useState<{ top: number; height: number } | null>(null);

  useIsomorphicLayoutEffect(() => {
    if (!show) return;
    const host = anchor.current?.closest<HTMLElement>('[role="dialog"]');
    if (!host) return;
    setBox({ top: host.scrollTop, height: host.clientHeight });
    const previous = host.style.overflowY;
    host.style.overflowY = "hidden";
    return () => {
      host.style.overflowY = previous;
    };
  }, [show]);

  return (
    <>
      <span ref={anchor} hidden />
      <AnimatePresence>
        {show && box ? (
          <motion.div
            aria-hidden
            className="absolute inset-x-0 z-30 grid place-items-center rounded-[inherit] bg-card/85 backdrop-blur-md"
            style={{ top: box.top, height: box.height }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <div className="flex flex-col items-center px-6 text-center">
              <div className="relative grid h-24 w-24 place-items-center">
                {!reduce
                  ? BURST.map((angle, i) => (
                      <motion.span
                        key={i}
                        className={cn("absolute rounded-full", i % 2 ? "h-1.5 w-1.5" : "h-2 w-2")}
                        style={{ background: BURST_COLORS[i % BURST_COLORS.length] }}
                        initial={{ x: 0, y: 0, opacity: 0, scale: 0.3 }}
                        animate={{
                          x: Math.cos(angle) * (i % 2 ? 50 : 60),
                          y: Math.sin(angle) * (i % 2 ? 50 : 60),
                          opacity: [0, 1, 0],
                          scale: [0.3, 1, 0.5],
                        }}
                        transition={{ duration: 0.75, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      />
                    ))
                  : null}
                {!reduce ? (
                  <motion.span
                    className="absolute inset-3 rounded-full border-2 border-positive-fill"
                    initial={{ scale: 0.7, opacity: 0.7 }}
                    animate={{ scale: 1.7, opacity: 0 }}
                    transition={{ duration: 0.8, delay: 0.12, ease: "easeOut" }}
                  />
                ) : null}
                <motion.span
                  className="grid h-16 w-16 place-items-center rounded-full bg-positive-fill text-white shadow-[0_12px_32px_-10px_hsl(var(--positive-fill)/0.8)]"
                  initial={reduce ? false : { scale: 0.3, rotate: -40 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 420, damping: 17 }}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-8 w-8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <motion.path
                      d="M6.5 12.5l3.6 3.6L17.5 8.5"
                      initial={reduce ? false : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.38, delay: 0.2, ease: [0.65, 0, 0.35, 1] }}
                    />
                  </svg>
                </motion.span>
              </div>
              <motion.p
                className="mt-3 text-sm font-medium text-muted-foreground"
                initial={reduce ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.22, type: "spring", stiffness: 380, damping: 30 }}
              >
                {title}
              </motion.p>
              <motion.p
                className={cn(
                  "tabular mt-1 text-[32px] font-semibold leading-tight tracking-[-0.03em]",
                  amountClassName,
                )}
                initial={reduce ? false : { opacity: 0, y: 12, filter: "blur(6px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                transition={{ delay: 0.28, type: "spring", stiffness: 320, damping: 26 }}
              >
                {amount}
              </motion.p>
              {detail ? (
                <motion.p
                  className="mt-1 max-w-[280px] truncate text-xs text-muted-foreground"
                  initial={reduce ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.36 }}
                >
                  {detail}
                </motion.p>
              ) : null}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
