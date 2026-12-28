"use client";

import * as React from "react";
import { animate, motion, useMotionValue, usePresence, useReducedMotion, type MotionValue } from "motion/react";
import type { AICard } from "@/lib/ai-cards";
import { Mascot, type Mood } from "./mascot";

/** Reaches past the window's edges, so its shadow isn't cut off. */
const OPEN = "inset(-60px -60px -60px -60px round 92px)";

/**
 * Opens and closes the assistant. The mascot leaves its corner and flies to its
 * seat while the window unfolds from where it stood; on the way out it carries
 * the window back into the corner. Draws only the mascot in flight.
 */
export function Flight({
  corner,
  panel,
  clip,
  opacity,
  mood,
  holding,
  onFlying,
}: {
  /** The button in the corner of the page. */
  corner: React.RefObject<HTMLElement>;
  /** The window. It holds an element marked `data-seat` where the mascot lands. */
  panel: React.RefObject<HTMLElement>;
  clip: MotionValue<string>;
  opacity: MotionValue<number>;
  mood: Mood;
  holding: AICard | null;
  onFlying: (flying: boolean) => void;
}) {
  const [present, leave] = usePresence();
  const reduce = useReducedMotion();
  const [seat, setSeat] = React.useState<{ left: number; top: number; height: number } | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const scale = useMotionValue(1);

  React.useLayoutEffect(() => {
    const running: Array<{ stop: () => void; finished: Promise<unknown> }> = [];
    let live = true;
    const whenDone = (then: () => void) => {
      void Promise.all(running.map((a) => a.finished)).then(() => {
        if (live) then();
      });
    };
    const stop = () => {
      live = false;
      running.forEach((a) => a.stop());
    };

    const from = corner.current?.getBoundingClientRect();
    const box = panel.current?.getBoundingClientRect();
    const spot = panel.current?.querySelector("[data-seat]")?.getBoundingClientRect();
    if (reduce || !from || !box || !spot || spot.height === 0) {
      clip.set("none");
      onFlying(false);
      running.push(animate(opacity, present ? 1 : 0, { duration: 0.18 }));
      if (!present) whenDone(() => leave?.());
      return stop;
    }

    // Measured from the middle: the button may be mid-press, and so a touch smaller.
    const cx = from.left + from.width / 2;
    const cy = from.top + from.height / 2;
    const shut = `inset(${cy - 26 - box.top}px ${box.right - cx - 22}px ${box.bottom - cy - 26}px ${cx - 22 - box.left}px round 24px)`;
    const away = {
      x: cx - (spot.left + spot.width / 2),
      y: cy - (spot.top + spot.height / 2),
      scale: (corner.current?.offsetHeight ?? from.height) / spot.height,
    };
    setSeat({ left: spot.left, top: spot.top, height: spot.height });
    onFlying(true);

    if (present) {
      clip.set(shut);
      x.set(away.x);
      y.set(away.y);
      scale.set(away.scale);
      // Sideways first, then up: a curve rather than a straight line.
      running.push(
        animate(opacity, 1, { duration: 0.12 }),
        animate(clip, OPEN, { type: "spring", visualDuration: 0.46, bounce: 0.08 }),
        animate(x, 0, { type: "spring", visualDuration: 0.4, bounce: 0.1 }),
        animate(y, 0, { type: "spring", visualDuration: 0.52, bounce: 0.26 }),
        animate(scale, 1, { type: "spring", visualDuration: 0.5, bounce: 0.2 }),
      );
      whenDone(() => {
        clip.set("none");
        // Landed: the seated mascot takes over, so this one has to go.
        onFlying(false);
        setSeat(null);
      });
    } else {
      clip.set(OPEN);
      const back = { duration: 0.44, ease: [0.5, 0, 0.1, 1] as const };
      running.push(
        animate(clip, shut, { ...back, delay: 0.05 }),
        animate(opacity, 0, { duration: 0.14, delay: 0.32 }),
        animate(x, away.x, { duration: 0.46, ease: [0.6, 0, 0.2, 1] }),
        animate(y, away.y, { duration: 0.46, ease: [0.36, -0.22, 0.3, 1] }),
        animate(scale, away.scale, back),
      );
      whenDone(() => leave?.());
    }
    return stop;
    // Runs once on the way in and once on the way out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [present]);

  if (!seat) return null;
  return (
    <motion.div
      aria-hidden
      data-flight
      style={{ ...seat, x, y, scale }}
      className="pointer-events-none fixed z-[60] will-change-transform"
    >
      <Mascot mood={mood} holding={holding} className="h-full" />
    </motion.div>
  );
}

/** Each part of the window lifts into place a beat after the one before, and clears out quickly on the way out. */
export function rise(delay: number) {
  return {
    initial: { opacity: 0, y: 22 },
    animate: {
      opacity: 1,
      y: 0,
      transition: { type: "spring", visualDuration: 0.36, bounce: 0.2, delay },
    },
    exit: { opacity: 0, y: 10, transition: { duration: 0.12 } },
  } as const;
}
