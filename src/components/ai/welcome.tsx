"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, CalendarClock, Target } from "lucide-react";
import { vizColor } from "@/components/charts/palette";
import { greetingFor } from "@/components/dashboard/overview-header";
import { LapGlyph } from "@/components/dashboard/attention-deck";
import { Masked, useMoney } from "@/components/kit/money";
import { IconChip } from "@/components/kit/widget";
import type { DashboardData } from "@/hooks/use-data";
import type { AICard } from "@/lib/ai-cards";
import { briefingFor, spendingClimb } from "@/lib/briefing";
import { cn } from "@/lib/utils";
import { rise } from "./flight";
import { Mascot, type Mood } from "./mascot";

const PILL =
  "mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground pl-4 pr-3 text-[13px] font-medium text-background outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * What the assistant opens on. It speaks first, with the one thing worth
 * knowing today; under that the mascot stands on this month's spending, a hill
 * of numbers it has climbed day by day.
 */
export function Welcome({
  data,
  mood,
  flying,
  onHello,
  onAsk,
  onNavigate,
}: {
  data?: DashboardData;
  mood: Mood;
  flying: boolean;
  onHello: () => void;
  onAsk: (text: string) => void;
  onNavigate: () => void;
}) {
  const [hovered, setHovered] = React.useState<AICard | null>(null);
  const scale = useScale();
  const briefing = React.useMemo(() => (data ? briefingFor(data, new Date()) : null), [data]);

  return (
    <div className="flex min-h-full flex-col pb-3">
      <motion.div {...rise(0.22)} className="min-h-[132px] pr-14">
        <p className="text-sm text-muted-foreground">{greetingFor(new Date().getHours())}</p>
        {briefing ? (
          <>
            <p className="mt-1 text-balance text-[27px] font-semibold leading-[1.14] tracking-[-0.03em]">
              {briefing.parts.map((part, i) => (typeof part === "string" ? part : <Sum key={i} value={part.amount} />))}
            </p>
            {briefing.link ? (
              <Link href={briefing.link.href} onClick={onNavigate} className={PILL}>
                {briefing.link.label}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </Link>
            ) : (
              <button type="button" onClick={() => onAsk(briefing.question)} className={PILL}>
                Show me
                <ArrowRight className="h-3.5 w-3.5" aria-hidden />
              </button>
            )}
          </>
        ) : (
          <div className="mt-2.5 space-y-2.5">
            <span className="shimmer block h-6 w-56 rounded-full" />
            <span className="shimmer block h-6 w-36 rounded-full" />
          </div>
        )}
      </motion.div>

      <Hill data={data} rows={scale.rows}>
        <button type="button" tabIndex={-1} aria-hidden onClick={onHello} className="block outline-none">
          <span data-seat className={cn("block", flying && "opacity-0")}>
            <span className="block" style={{ height: scale.mascot }}>
              <Mascot mood={mood} holding={hovered} follow className="h-full" />
            </span>
          </span>
        </button>
      </Hill>

      <ul className="mt-4 grid auto-rows-fr grid-cols-2 gap-2">
        {useTiles(data).map((tile, i) => (
          <motion.li key={tile.label} {...rise(0.3 + i * 0.045)}>
            <button
              type="button"
              aria-label={`${tile.label}: ${tile.question}`}
              onClick={() => onAsk(tile.question)}
              onPointerEnter={() => setHovered(tile.card)}
              onPointerLeave={() => setHovered(null)}
              onFocus={() => setHovered(tile.card)}
              onBlur={() => setHovered(null)}
              className="flex h-full w-full items-center gap-3 rounded-[20px] bg-card p-3 text-left outline-none transition-transform hover:-translate-y-0.5 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring md:bg-muted/60"
            >
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center max-[339px]:hidden">
                {data ? tile.glyph : <span className="shimmer h-9 w-9 rounded-full" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium tracking-tight">{tile.label}</span>
                <span className="block truncate text-xs leading-5 text-muted-foreground">
                  {data ? tile.fact : <span className="shimmer inline-block h-2.5 w-16 rounded-full" />}
                </span>
              </span>
            </button>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function Sum({ value }: { value: number }) {
  const money = useMoney();
  return <Masked className="tabular whitespace-nowrap">{money.compact(value)}</Masked>;
}

/* ── The hill ─────────────────────────────────────────────────────────── */

const CELL_W = 9;
const CELL_H = 11;
/** The days climb this much of the width; the rest is level ground at today's height, for the mascot. */
const SLOPE = 0.6;
/** Fixed digits per cell, so the hill holds still between redraws. */
const digitAt = (c: number, r: number) =>
  String(Math.floor(Math.abs(Math.sin(c * 127.1 + r * 311.7) * 43758.5453) % 10));

/** A taller window gets a taller hill. */
function useScale() {
  const [height, setHeight] = React.useState(() => window.innerHeight);
  React.useEffect(() => {
    const update = () => setHeight(window.innerHeight);
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return height >= 760
    ? { rows: 12, mascot: 172 }
    : height >= 660
      ? { rows: 8, mascot: 140 }
      : { rows: 5, mascot: 108 };
}

function Hill({ data, rows, children }: { data?: DashboardData; rows: number; children: React.ReactNode }) {
  const height = rows * CELL_H;
  const reduce = useReducedMotion();
  const money = useMoney();
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [day, setDay] = React.useState<number | null>(null);
  const climb = React.useMemo(() => (data ? spendingClimb(data.series, new Date()) : null), [data]);
  const grown = React.useRef(0);

  React.useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !climb) return;
    const { days, total, biggest } = climb;
    let frame = 0;

    const draw = () => {
      const width = el.clientWidth;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(width * ratio);
      el.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      const style = getComputedStyle(el);
      const ink = style.color;
      const accent = `hsl(${style.getPropertyValue("--viz-7")})`;
      const cols = Math.ceil(width / CELL_W);
      const slope = Math.max(1, Math.round(cols * SLOPE));
      for (let c = 0; c < cols; c++) {
        const i = Math.min(days.length - 1, Math.floor((c / slope) * days.length));
        const level = total > 0 ? days[i].total / total : 1;
        const below = total > 0 ? (days[i].total - days[i].spent) / total : 0;
        // It rises from the left as the window opens.
        const sweep = Math.min(1, Math.max(0, grown.current * 1.6 - (c / cols) * 0.6));
        const tall = Math.max(1, Math.round(level * rows)) * sweep;
        for (let r = 0; r < tall; r++) {
          const lit = day !== null && i === day && c < slope;
          const jump = i === biggest && c < slope && r >= Math.floor(below * rows);
          ctx.fillStyle = jump ? accent : ink;
          ctx.globalAlpha = lit ? 1 : (0.16 + 0.42 * ((r + 1) / rows)) * (day === null ? 1 : 0.55) * (jump ? 2 : 1);
          ctx.fillText(total > 0 ? digitAt(c, r) : "0", c * CELL_W + CELL_W / 2, height - r * CELL_H - 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const began = performance.now();
    const from = grown.current;
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - began) / 800));
      grown.current = reduce ? 1 : Math.max(from, 1 - (1 - t) ** 3);
      draw();
      if (grown.current < 1) frame = requestAnimationFrame(tick);
    };
    tick(began);

    const resize = new ResizeObserver(draw);
    resize.observe(el);
    // The ink follows light and dark mode.
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
    };
  }, [climb, day, height, reduce, rows]);

  const at = climb && day !== null ? climb.days[day] : null;
  const left = climb && day !== null ? ((day + 0.5) / climb.days.length) * SLOPE * 100 : 0;
  const top = climb && at && climb.total > 0 ? (1 - at.total / climb.total) * height : 0;
  const peak = climb && climb.biggest >= 0 ? climb.days[climb.biggest] : null;

  return (
    <figure className="relative -mx-4 mt-auto pt-2 md:-mx-5">
      <div className="relative z-10 flex justify-end pr-[9%]">
        <div className="-mb-[7px]">{children}</div>
      </div>
      <div
        className="relative touch-pan-y"
        onPointerMove={(e) => {
          if (!climb || climb.total === 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          const i = Math.floor(((e.clientX - box.left) / box.width / SLOPE) * climb.days.length);
          setDay(i >= 0 && i < climb.days.length ? i : null);
        }}
        onPointerLeave={() => setDay(null)}
        onPointerCancel={() => setDay(null)}
      >
        <canvas ref={canvas} aria-hidden className="block w-full text-foreground" style={{ height }} />
        {at ? (
          <span
            aria-hidden
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-xs font-medium text-background"
            style={{ left: `max(3.75rem, ${left}%)`, top: top - 6 }}
          >
            {format(at.date, "d MMM")}{" "}
            <span className="tabular font-semibold">
              {at.spent > 0 ? <Masked>{money.compact(at.spent)}</Masked> : "nothing spent"}
            </span>
          </span>
        ) : null}
      </div>
      <figcaption className="mt-2 flex h-4 items-center justify-between px-4 text-[11px] text-muted-foreground md:px-5">
        {climb ? (
          <>
            <span className="flex items-center gap-1.5">
              {peak ? (
                <>
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--viz-7))]" />
                  Biggest day, {format(peak.date, "d MMM")}
                </>
              ) : (
                format(new Date(), "MMMM")
              )}
            </span>
            <span>
              {climb.total > 0 ? (
                <>
                  <Masked className="tabular font-semibold text-foreground">{money.compact(climb.total)}</Masked> spent
                  by today
                </>
              ) : (
                "Nothing spent yet"
              )}
            </span>
          </>
        ) : null}
      </figcaption>
    </figure>
  );
}

/* ── The four questions ───────────────────────────────────────────────── */

interface Tile {
  card: AICard;
  label: string;
  question: string;
  fact: React.ReactNode;
  /** A small picture of the answer, drawn from the same numbers. */
  glyph: React.ReactNode;
}

function useTiles(data?: DashboardData): Tile[] {
  const money = useMoney();
  return React.useMemo(() => {
    const spending = [...(data?.categoryBreakdown ?? [])].sort((a, b) => b.amount - a.amount);
    const budgets = [...(data?.budgets ?? [])].sort((a, b) => b.usage - a.usage);
    const over = budgets.filter((b) => b.status === "OVER_BUDGET").length;
    const near = budgets.filter((b) => b.status === "NEAR_LIMIT").length;
    const bill = data?.upcomingRecurring.find((r) => r.type !== "INCOME");
    const income = Number(data?.summary.income ?? 0);
    const expense = Number(data?.summary.expense ?? 0);
    const net = income - expense;
    return [
      {
        card: "spending",
        label: "My spending",
        question: "Where did my money go?",
        fact: spending[0] ? `Mostly ${spending[0].name}` : "No spending yet",
        glyph: <ShareRing parts={spending.map((c, i) => ({ value: c.amount, color: c.color ?? vizColor(i) }))} />,
      },
      {
        card: "budgets",
        label: "My budgets",
        question: "Am I over budget?",
        fact:
          budgets.length === 0
            ? "No budgets yet"
            : over
              ? `${over} over`
              : near
                ? `${near} near limit`
                : "All on track",
        glyph: budgets[0] ? (
          <LapGlyph share={budgets[0].usage} tint={over ? "negative" : near ? "caution" : "positive"} />
        ) : (
          <IconChip icon={<Target />} tint="neutral" />
        ),
      },
      {
        card: "upcoming",
        label: "My next bill",
        question: "What's due next?",
        fact: bill ? bill.name : "No bills yet",
        glyph: bill ? <DateLeaf date={new Date(bill.date)} /> : <IconChip icon={<CalendarClock />} tint="neutral" />,
      },
      {
        card: "cashflow",
        label: "My month",
        question: "How is this month going?",
        fact:
          income === 0 && expense === 0 ? (
            "Nothing yet"
          ) : (
            <>
              <Masked>{money.compact(Math.abs(net))}</Masked> {net >= 0 ? "kept" : "short"}
            </>
          ),
        glyph: <InOut income={income} expense={expense} />,
      },
    ];
  }, [data, money]);
}

/** The three biggest categories around a ring, everything else in grey. */
function ShareRing({ parts }: { parts: Array<{ value: number; color: string }> }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  let start = 0;
  const arc = { cx: 18, cy: 18, r: 14, fill: "none", strokeWidth: 5, pathLength: 100 };
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90">
      <circle {...arc} stroke="hsl(var(--foreground) / 0.12)" />
      {total > 0
        ? parts.slice(0, 3).map((p, i) => {
            const share = (p.value / total) * 100;
            const from = start;
            start += share;
            return (
              <circle
                key={i}
                {...arc}
                stroke={p.color}
                strokeDasharray={`${Math.max(1, share - 2.5)} 100`}
                strokeDashoffset={-from}
              />
            );
          })
        : null}
    </svg>
  );
}

/** A page off a calendar, on the day it falls due. */
function DateLeaf({ date }: { date: Date }) {
  return (
    <span className="grid h-9 w-9 overflow-hidden rounded-[11px] bg-background text-center leading-none shadow-card md:bg-card">
      <span className="bg-[hsl(var(--viz-7))] pt-[2px] text-[8px] font-semibold uppercase tracking-wide text-white">
        {format(date, "MMM")}
      </span>
      <span className="tabular pt-0.5 text-[15px] font-semibold tracking-tight">{format(date, "d")}</span>
    </span>
  );
}

/** Money in beside money out, to the same scale. */
function InOut({ income, expense }: { income: number; expense: number }) {
  const top = Math.max(income, expense) || 1;
  const height = (value: number) => 4 + (value / top) * 26;
  return (
    <svg width="36" height="36" viewBox="0 0 36 36">
      <rect x="7" y={33 - height(income)} width="9" height={height(income)} rx="4" fill="hsl(var(--positive-fill))" />
      <rect
        x="20"
        y={33 - height(expense)}
        width="9"
        height={height(expense)}
        rx="4"
        fill="hsl(var(--foreground) / 0.28)"
      />
    </svg>
  );
}
