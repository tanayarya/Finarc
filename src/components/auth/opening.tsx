"use client";

import * as React from "react";
import { motion } from "motion/react";
import { Logo } from "@/components/kit/logo";

/** The logo keeps this id from here to the lock screen, so it glides up instead of appearing twice. */
export const LOGO_ID = "opening-logo";
export const LOGO_SIZE = "h-[22px] md:h-[25px]";

/**
 * Shown until the app knows who is there. It is part of the page itself, so it
 * is on screen before any code has arrived. Quick starts see only the logo; a
 * slower one sees light pass over it, so it never looks frozen.
 */
export function Opening() {
  return (
    <div role="status" className="grid min-h-dvh place-items-center bg-background px-6">
      <span className="sr-only">Opening Finarc</span>
      <div className="relative">
        <motion.div layoutId={LOGO_ID} className="opening-logo relative">
          <Logo className={LOGO_SIZE} />
          <span aria-hidden className="opening-light absolute inset-0">
            <Logo className={LOGO_SIZE} />
          </span>
        </motion.div>
        <p className="opening-late absolute left-1/2 top-full mt-6 -translate-x-1/2 whitespace-nowrap text-xs text-muted-foreground">
          Taking a little longer than usual
        </p>
      </div>
    </div>
  );
}

/** The same screen fading off the app once it is there. */
export function OpeningFade({ onDone }: { onDone: () => void }) {
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      onAnimationComplete={onDone}
      className="pointer-events-none fixed inset-0 z-[100] grid place-items-center bg-background"
    >
      <Logo className={LOGO_SIZE} />
    </motion.div>
  );
}
