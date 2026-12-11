"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";
import { spring, stagger } from "./motion";

/* ── Tints: one name per data color, usable for chips, dots and fills ───── */

export type Tint =
  | "brand"
  | "violet"
  | "pink"
  | "amber"
  | "teal"
  | "sky"
  | "coral"
  | "lime"
  | "positive"
  | "negative"
  | "caution"
  | "neutral";

/** CSS color (fill) and a text-safe shade for each tint. */
export const TINTS: Record<Tint, { fill: string; text: string }> = {
  brand: { fill: "hsl(var(--brand))", text: "hsl(var(--brand))" },
  violet: { fill: "hsl(var(--viz-2))", text: "hsl(var(--viz-2))" },
  pink: { fill: "hsl(var(--viz-3))", text: "hsl(var(--viz-3))" },
  amber: { fill: "hsl(var(--viz-4))", text: "hsl(var(--caution))" },
  teal: { fill: "hsl(var(--viz-5))", text: "hsl(var(--viz-5))" },
  sky: { fill: "hsl(var(--viz-6))", text: "hsl(var(--viz-6))" },
  coral: { fill: "hsl(var(--viz-7))", text: "hsl(var(--viz-7))" },
  lime: { fill: "hsl(var(--viz-8))", text: "hsl(var(--viz-8))" },
  positive: { fill: "hsl(var(--positive-fill))", text: "hsl(var(--positive))" },
  negative: { fill: "hsl(var(--negative-fill))", text: "hsl(var(--negative))" },
  caution: { fill: "hsl(var(--caution-fill))", text: "hsl(var(--caution))" },
  neutral: { fill: "hsl(var(--muted-foreground))", text: "hsl(var(--muted-foreground))" },
};

/* ── The card every dashboard widget renders in ─────────────────────────── */

export interface WidgetCardProps extends Omit<HTMLMotionProps<"section">, "children"> {
  /** Position on the page; staggers the entrance. */
  index?: number;
  /** Accessible name for the region. */
  label?: string;
  children: React.ReactNode;
}

export function WidgetCard({ index = 0, label, className, children, onAnimationComplete, ...rest }: WidgetCardProps) {
  const reduce = useReducedMotion();
  // The stagger belongs to the entrance only; hover and press settle at once.
  const [landed, setLanded] = React.useState(false);
  return (
    <motion.section
      aria-label={label}
      initial={reduce ? false : { opacity: 0, y: 18, scale: 0.985, filter: "blur(6px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
      transition={landed ? spring.snappy : { ...spring.soft, delay: stagger(index) }}
      onAnimationComplete={(definition) => {
        setLanded(true);
        onAnimationComplete?.(definition);
      }}
      className={cn("surface @container relative flex min-w-0 flex-col p-5 md:p-6", className)}
      {...rest}
    >
      {children}
    </motion.section>
  );
}

export function IconChip({
  icon,
  tint = "brand",
  size = "md",
  className,
}: {
  icon: React.ReactNode;
  tint?: Tint;
  size?: "sm" | "md";
  className?: string;
}) {
  const color = TINTS[tint];
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center rounded-full",
        size === "md" ? "h-9 w-9 [&_svg]:h-[18px] [&_svg]:w-[18px]" : "h-7 w-7 [&_svg]:h-3.5 [&_svg]:w-3.5",
        className
      )}
      style={{ color: color.text }}
    >
      <span className="absolute inset-0 rounded-full opacity-[0.13]" style={{ background: color.fill }} />
      <span className="relative">{icon}</span>
    </span>
  );
}

export function WidgetHeader({
  icon,
  tint = "brand",
  title,
  subtitle,
  action,
  className,
  titleId,
}: {
  icon?: React.ReactNode;
  tint?: Tint;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  titleId?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      {icon ? <IconChip icon={icon} tint={tint} /> : null}
      <div className="min-w-0 flex-1 pt-px">
        <h3 id={titleId} className="truncate text-[15px] font-semibold leading-5 tracking-tight">
          {title}
        </h3>
        {subtitle ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1.5">{action}</div> : null}
    </div>
  );
}

/** "View all →" style link for a widget header. */
export function WidgetLink({ href, children = "View all" }: { href: string; children?: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="group inline-flex h-8 items-center gap-0.5 rounded-full pl-3 pr-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}

/** Footer pinned to the bottom of a list card: "+3 more budgets →". */
export function MoreLink({ href, count, noun }: { href: string; count: number; noun: string }) {
  return (
    <div className="mt-auto pt-4">
      <Link
        href={href}
        className="group flex h-9 items-center justify-center gap-1 rounded-full border border-border text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        +{count} more {noun}
        {count === 1 ? "" : "s"}
        <ChevronRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
      </Link>
    </div>
  );
}

/* ── Change pill: green when the move is good, red when it is not ───────── */

export function DeltaPill({
  value,
  invert = false,
  className,
  digits = 1,
}: {
  /** Fractional change, 0.12 = +12%. */
  value: number;
  /** For costs: a fall is good. */
  invert?: boolean;
  className?: string;
  digits?: number;
}) {
  const finite = Number.isFinite(value);
  const up = finite && value > 0.0005;
  const down = finite && value < -0.0005;
  const good = invert ? down : up;
  const bad = invert ? up : down;
  const Icon = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
  return (
    <span
      className={cn(
        "tabular inline-flex shrink-0 items-center gap-0.5 rounded-full py-0.5 pl-1 pr-2 text-[11px] font-semibold",
        good && "bg-positive-fill/15 text-positive",
        bad && "bg-negative-fill/15 text-negative",
        !good && !bad && "bg-muted text-muted-foreground",
        className
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span className="sr-only">{up ? "Up" : down ? "Down" : "No change"} </span>
      {finite ? formatPercent(Math.abs(value), digits) : "—"}
    </span>
  );
}

/* ── Small helpers ───────────────────────────────────────────────────────── */

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span aria-hidden className={cn("inline-block h-2 w-2 shrink-0 rounded-full", className)} style={{ background: color }} />;
}

export function EmptyNote({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center",
        className
      )}
    >
      {icon ? <div className="mb-2 text-muted-foreground [&_svg]:h-5 [&_svg]:w-5">{icon}</div> : null}
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 max-w-[260px] text-xs text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}
