"use client";

import * as React from "react";
import { useReducedMotion } from "motion/react";
import { Masked } from "@/components/kit/money";
import { splitAmounts } from "@/lib/ai-cards";
import { cn } from "@/lib/utils";

const digit = () => String(Math.floor(Math.random() * 10));

/* ── A chart made of numbers ──────────────────────────────────────────── */

const CELL_W = 9;
const CELL_H = 11;

/** Columns of digits that rise and fall like a chart, for while an answer is worked out. */
export function DigitField({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLCanvasElement>(null);

  React.useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let frame = 0;
    let last = 0;
    let cells: string[] = [];
    let cols = 0;
    let rows = 0;
    let width = 0;
    let height = 0;

    const measure = () => {
      ({ width, height } = canvas.getBoundingClientRect());
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      cols = Math.floor(width / CELL_W);
      rows = Math.floor(height / CELL_H);
      cells = Array.from({ length: cols * rows }, digit);
    };

    const draw = (time: number) => {
      const t = time / 1000;
      const inset = (width - cols * CELL_W) / 2 + CELL_W / 2;
      ctx.clearRect(0, 0, width, height);
      ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (let c = 0; c < cols; c++) {
        // Three slow waves read as a price line; the ends taper off.
        const edge = Math.sin((Math.PI * (c + 0.5)) / cols) ** 0.6;
        const wave =
          0.52 +
          0.26 * Math.sin(c * 0.31 + t * 1.7) +
          0.16 * Math.sin(c * 0.83 - t * 2.3) +
          0.1 * Math.sin(c * 1.9 + t * 3.1);
        const tall = Math.max(1, wave * edge * rows * 0.88);
        for (let r = 0; r < rows; r++) {
          const above = r - tall;
          // A few loose digits drift off the top of the taller columns.
          const loose = above > 0.5 && above < 3 && (c * 7 + r * 13 + Math.floor(t * 5)) % 23 === 0;
          if (above >= 0 && !loose) continue;
          const cell = c * rows + r;
          if (Math.random() < 0.13) cells[cell] = digit();
          ctx.globalAlpha = loose ? 0.4 : 0.42 + 0.4 * (r / tall);
          ctx.fillText(cells[cell], inset + c * CELL_W, height - r * CELL_H - 3);
        }
      }
      ctx.globalAlpha = 1;
    };

    const tick = (time: number) => {
      if (time - last >= 48) {
        last = time;
        draw(time);
      }
      frame = requestAnimationFrame(tick);
    };
    const resize = new ResizeObserver(() => {
      measure();
      draw(performance.now());
    });
    resize.observe(canvas);
    if (!reduce) frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [reduce]);

  return <canvas ref={ref} aria-hidden className={cn("pointer-events-none block", className)} />;
}

/* ── Text that settles out of numbers ─────────────────────────────────── */

/** Each letter keeps its own width, with a digit drawn over it, so nothing moves while it settles. */
function Jumbled({ text }: { text: string }) {
  return (
    <>
      {Array.from(text).map((char, i) =>
        /[^\p{L}\p{N}]/u.test(char) ? (
          char
        ) : (
          <span key={i} data-digit={digit()} className="jumble">
            {char}
          </span>
        ),
      )}
    </>
  );
}

/** Letters being decoded at once. Amounts keep rolling a little longer than words. */
const WINDOW = 10;
const AMOUNT_LAG = 14;

/**
 * Text whose letters arrive as numbers and settle left to right. Amounts stand
 * out, and are hidden along with every other amount in the app.
 */
export function Figures({ text, play = false, delay = 0 }: { text: string; play?: boolean; delay?: number }) {
  const reduce = useReducedMotion();
  const end = text.length + WINDOW + AMOUNT_LAG;
  const [front, setFront] = React.useState(play && !reduce ? 0 : end);

  const before = React.useRef("");

  React.useEffect(() => {
    // An answer still being written only settles what was added to it.
    const from = before.current && text.startsWith(before.current) ? before.current.length : 0;
    before.current = text;
    if (!play || reduce) return setFront(end);
    const length = Math.min(1500, 650 + (text.length - from) * 9);
    const began = performance.now() + (from > 0 ? 0 : delay);
    const timer = window.setInterval(() => {
      const done = Math.max(0, (performance.now() - began) / length);
      setFront(done >= 1 ? end : from + Math.floor(done * (end - from)));
      if (done >= 1) window.clearInterval(timer);
    }, 45);
    return () => window.clearInterval(timer);
  }, [play, reduce, text, end, delay]);

  let at = 0;
  return (
    <>
      {splitAmounts(text).map((part, i) => {
        const reached = front - at;
        at += part.text.length;
        const settled = Math.max(0, front >= end ? part.text.length : reached - (part.amount ? AMOUNT_LAG : 0));
        const busyUntil = Math.max(settled, Math.min(part.text.length, reached + WINDOW * (front > 0 ? 1 : 0)));
        const body = (
          <>
            {part.text.slice(0, settled)}
            <Jumbled text={part.text.slice(settled, busyUntil)} />
            <span className="opacity-0">{part.text.slice(busyUntil)}</span>
          </>
        );
        if (!part.amount) return <React.Fragment key={i}>{body}</React.Fragment>;
        return (
          <span key={i} className="tabular font-semibold text-foreground">
            {part.text.endsWith("%") ? body : <Masked>{body}</Masked>}
          </span>
        );
      })}
    </>
  );
}
