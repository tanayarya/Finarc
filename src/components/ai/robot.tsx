"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";

export type Mood = "idle" | "thinking" | "happy";

/**
 * The assistant's face: a dark head, two eyes and an antenna that arcs like the
 * logo. It blinks, watches the pointer when `follow` is on, looks around while
 * thinking and smiles with its eyes once it has an answer.
 */
export function Robot({
  size = 56,
  mood = "idle",
  follow = false,
  className,
}: {
  size?: number;
  mood?: Mood;
  follow?: boolean;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = React.useRef<SVGSVGElement>(null);
  const [look, setLook] = React.useState({ x: 0, y: 0 });

  React.useEffect(() => {
    if (!follow || reduce || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const reach = Math.min(1, Math.hypot(dx, dy) / 240) / (Math.hypot(dx, dy) || 1);
        // Whole steps only, so a still-ish pointer doesn't keep redrawing it.
        setLook({ x: Math.round(dx * reach * 5), y: Math.round(dy * reach * 4) });
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [follow, reduce]);

  const thinking = mood === "thinking" && !reduce;
  const eyes = thinking ? { x: [-4, 4, 4, -4, -4], y: [-3, -3, -1, -1, -3] } : { x: look.x, y: look.y };

  return (
    <svg ref={ref} aria-hidden width={size} height={size} viewBox="0 0 56 56" className={className} overflow="visible">
      <path
        d="M17 14C20 4 33 1.5 39 7"
        fill="none"
        stroke="hsl(var(--foreground))"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray="3.4 3.6"
      />
      <motion.circle
        cx="41.5"
        cy="9"
        r="3.2"
        fill="hsl(var(--brand))"
        animate={thinking ? { opacity: [1, 0.25, 1] } : { opacity: 1 }}
        transition={thinking ? { duration: 0.9, repeat: Infinity } : { duration: 0.2 }}
      />
      <rect x="4" y="14" width="48" height="39" rx="17" fill="hsl(var(--foreground))" />
      <motion.g
        animate={eyes}
        transition={
          thinking
            ? { duration: 2.2, repeat: Infinity, ease: "easeInOut" }
            : { type: "spring", stiffness: 260, damping: 22 }
        }
      >
        {mood === "happy" ? (
          <g fill="none" stroke="hsl(var(--background))" strokeWidth="4" strokeLinecap="round">
            <path d="M16 35.5Q20 29.5 24 35.5" />
            <path d="M32 35.5Q36 29.5 40 35.5" />
          </g>
        ) : (
          <g className="robot-blink" fill="hsl(var(--background))">
            <rect x="17.25" y="27.5" width="5.5" height="12" rx="2.75" />
            <rect x="33.25" y="27.5" width="5.5" height="12" rx="2.75" />
          </g>
        )}
      </motion.g>
    </svg>
  );
}
