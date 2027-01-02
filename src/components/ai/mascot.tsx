"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { AICard } from "@/lib/ai-cards";
import { cn } from "@/lib/utils";

export type Mood = "idle" | "typing" | "thinking" | "happy";

/** What it picks up for each subject. */
const HOLDS: Record<AICard, string> = {
  spending: "bag",
  budgets: "target",
  upcoming: "calendar",
  cards: "card",
  investments: "bars",
  invested: "bars",
  networth: "coin",
  cashflow: "piggy",
  accounts: "wallet",
};

/** How far the eyes lean towards the pointer, from -1 to 1. */
function usePointerLean(on: boolean, ref: React.RefObject<Element>) {
  const [lean, setLean] = React.useState({ x: 0, y: 0 });
  React.useEffect(() => {
    if (!on || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height / 2);
        const far = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1, far / 240) / far;
        // Coarse steps, so a nearly still pointer doesn't keep redrawing it.
        setLean({ x: Math.round(dx * reach * 5) / 5, y: Math.round(dy * reach * 5) / 5 });
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
    };
  }, [on, ref]);
  return lean;
}

const SPRING = { type: "spring", stiffness: 260, damping: 17 } as const;
const PROP = 177;
const EYES = { x: 214, y: 201 };

/**
 * The assistant's mascot. It breathes, blinks and watches the pointer; looks
 * down while you type; bobs while it works; throws its hands up when it has the
 * answer, and holds whatever `holding` is about.
 */
export function Mascot({
  mood = "idle",
  follow = false,
  holding = null,
  className,
}: {
  mood?: Mood;
  follow?: boolean;
  holding?: AICard | null;
  className?: string;
}) {
  const uid = React.useId().replace(/:/g, "");
  const reduce = useReducedMotion();
  const ref = React.useRef<SVGSVGElement>(null);
  const lean = usePointerLean(follow && !reduce, ref);
  const thinking = mood === "thinking" && !reduce;
  const happy = mood === "happy";
  const item = happy ? null : holding;
  const move = reduce ? { duration: 0 } : SPRING;

  return (
    <svg ref={ref} aria-hidden viewBox="50 14 320 400" overflow="visible" className={cn("h-16 w-auto", className)}>
      <defs>
        <radialGradient id={uid}>
          <stop offset="0" stopColor="#000" stopOpacity="0.5" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="210" cy="398" rx="135" ry="15" fill={`url(#${uid})`} opacity="0.5" />

      {/* Feet stay on the ground, except in a hop. */}
      <motion.g
        animate={happy && !reduce ? { y: [0, -26, 0, -8, 0] } : { y: 0 }}
        transition={{ duration: 0.75, ease: "easeOut" }}
      >
        <g transform="translate(160 367) rotate(8)">
          <Part name="foot" size={135} />
        </g>
        <g transform="translate(260 367) scale(-1 1) rotate(8)">
          <Part name="foot" size={135} />
        </g>

        <motion.g
          style={{ transformBox: "view-box", transformOrigin: "210px 350px" }}
          animate={
            reduce ? undefined : thinking ? { y: [0, -9, 0], rotate: [-3.5, 3.5, -3.5] } : { y: [0, -3, 0], rotate: 0 }
          }
          transition={{ duration: thinking ? 1.15 : 3.4, repeat: Infinity, ease: "easeInOut" }}
        >
          <g transform="translate(210 201)">
            <Part name="body" size={360} />
          </g>

          <motion.g
            animate={
              thinking
                ? { x: [-9, 9, -9], y: -9 }
                : mood === "typing"
                  ? { x: 0, y: 13 }
                  : { x: lean.x * 13, y: lean.y * 10 }
            }
            transition={thinking ? { duration: 2.3, repeat: Infinity, ease: "easeInOut" } : move}
          >
            {happy ? (
              <g fill="#fdfdfe">
                <path d={smile(EYES.x - 28, EYES.y, 22)} />
                <path d={smile(EYES.x + 28, EYES.y, 24.5)} />
              </g>
            ) : (
              <g className="mascot-blink" fill="#fdfdfe">
                <ellipse cx={EYES.x - 28} cy={EYES.y} rx="22" ry="44" />
                <ellipse cx={EYES.x + 28} cy={EYES.y} rx="24.5" ry="48" />
              </g>
            )}
          </motion.g>

          <AnimatePresence initial={false}>
            {item ? (
              <motion.g
                key={item}
                initial={reduce ? false : { scale: 0.2, y: 40, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: 0.2, y: 40, opacity: 0, transition: { duration: 0.12 } }}
                transition={move}
              >
                <ellipse cx="210" cy="322" rx="92" ry="72" fill={`url(#${uid})`} opacity="0.75" />
                <image
                  href={`/mascot/${HOLDS[item]}.webp`}
                  x={-PROP / 2}
                  y={-PROP / 2}
                  width={PROP}
                  height={PROP}
                  transform="translate(210 313) rotate(-4)"
                />
              </motion.g>
            ) : null}
          </AnimatePresence>

          {[-1, 1].map((side) => {
            const at = happy
              ? { x: 210 + side * 124, y: 196, rotate: side * 158 }
              : item
                ? { x: 210 + side * 78, y: 313, rotate: side * -12 }
                : { x: 210 + side * 114, y: 267, rotate: side * -16 };
            return (
              <motion.g key={side} initial={false} animate={{ x: at.x, y: at.y }} transition={move}>
                {item ? <ellipse cx={side * -5} cy="9" rx="44" ry="58" fill={`url(#${uid})`} opacity="0.55" /> : null}
                <motion.g initial={false} animate={{ rotate: at.rotate }} transition={move}>
                  <g transform={side > 0 ? "scale(-1 1)" : undefined}>
                    <Part name="hand" size={135} />
                  </g>
                </motion.g>
              </motion.g>
            );
          })}
        </motion.g>
      </motion.g>
    </svg>
  );
}

/** One rendered piece, centred on its own origin. A lighter render stands off dark backgrounds. */
function Part({ name, size }: { name: "body" | "hand" | "foot"; size: number }) {
  const box = { x: -size / 2, y: -size / 2, width: size, height: size };
  return (
    <>
      <image href={`/mascot/${name}.webp`} {...box} className="dark:hidden" />
      <image href={`/mascot/${name}-dark.webp`} {...box} className="hidden dark:block" />
    </>
  );
}

/** A closed, smiling eye: a dome with a soft floor. */
function smile(x: number, y: number, r: number) {
  return `M${x - r} ${y + 14}C${x - r} ${y - 40} ${x + r} ${y - 40} ${x + r} ${y + 14}Q${x + r} ${y + 20} ${x + r - 7} ${y + 18}Q${x} ${y + 6} ${x - r + 7} ${y + 18}Q${x - r} ${y + 20} ${x - r} ${y + 14}Z`;
}
