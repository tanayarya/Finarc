"use client";

import * as React from "react";
import Link from "next/link";
import { addDays, differenceInCalendarDays, format } from "date-fns";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Inbox, LockOpen, X } from "lucide-react";
import { useAppLock } from "@/components/auth/app-lock";
import { Masked, useMoney } from "@/components/kit/money";
import { IconChip, TINTS, type Tint } from "@/components/kit/widget";
import type { DashboardData } from "@/hooks/use-data";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface Alert {
  key: string;
  /** What it is about. A dismissed alert comes back when this changes. */
  about: string;
  href: string;
  /** "3 due" + "this week". */
  lead: string;
  rest: string;
  detail: React.ReactNode;
  glyph: React.ReactNode;
}

function dayLabel(date: Date, today: Date) {
  const days = differenceInCalendarDays(date, today);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return format(date, "EEEE");
}

/** What needs attention, each with its own small picture and the first thing to act on. */
function useAlerts(data?: DashboardData): Alert[] {
  const money = useMoney();
  const locked = useAppLock();
  const today = new Date();
  const alerts: Alert[] = [];
  if (!data) return alerts;

  const due = [
    ...data.upcomingRecurring.filter((r) => r.type !== "INCOME").map((r) => ({ name: r.name, date: new Date(r.date) })),
    ...data.creditObligations
      .filter((c) => c.daysUntilDue != null && Number(c.balance) > 0)
      .map((c) => ({ name: c.name, date: addDays(today, c.daysUntilDue as number) })),
  ]
    .map((item) => ({ ...item, days: differenceInCalendarDays(item.date, today) }))
    .filter((item) => item.days <= 7)
    .sort((a, b) => a.days - b.days);
  if (due.length > 0)
    alerts.push({
      key: "due",
      // Hidden bills speak up again the day before.
      about: [...due.map((d) => `${d.name}@${format(d.date, "yyyy-MM-dd")}`), due[0].days <= 1 ? "soon" : ""].join("|"),
      href: "#upcoming",
      lead: `${due.length} due`,
      rest: "this week",
      detail: `${due[0].name}, ${dayLabel(due[0].date, today)}`,
      glyph: <WeekGlyph days={due.map((d) => d.days)} />,
    });

  const over = data.budgets
    .filter((b) => b.status === "OVER_BUDGET")
    .sort((a, b) => Number(a.remaining) - Number(b.remaining));
  if (over.length > 0)
    alerts.push({
      key: "over",
      about: over
        .map((b) => b.id)
        .sort()
        .join("|"),
      href: "/budgets",
      lead: `${over.length} over`,
      rest: "budget",
      detail: (
        <>
          {over[0].name}, <Masked>{money.compact(Number(over[0].spent) - Number(over[0].allocated))}</Masked> over
        </>
      ),
      glyph: <LapGlyph share={share(over[0])} tint="negative" />,
    });

  const near = data.budgets.filter((b) => b.status === "NEAR_LIMIT").sort((a, b) => share(b) - share(a));
  if (near.length > 0)
    alerts.push({
      key: "near",
      about: near
        .map((b) => b.id)
        .sort()
        .join("|"),
      href: "/budgets",
      lead: `${near.length} near`,
      rest: "limit",
      detail: (
        <>
          {near[0].name}, <Masked>{money.compact(Math.max(0, Number(near[0].remaining)))}</Masked> left
        </>
      ),
      glyph: <LapGlyph share={share(near[0])} tint="caution" />,
    });

  const reviews = [
    ...data.maturedHoldings.map((h) => h.name),
    ...data.savingsInterestReviews.map((r) => r.accountName),
    ...data.bondInterestReviews.map((r) => r.name),
  ];
  if (reviews.length > 0)
    alerts.push({
      key: "reviews",
      about: [...reviews].sort().join("|"),
      href: "#reviews",
      lead: `${reviews.length} waiting`,
      rest: "to review",
      detail: reviews[0],
      glyph: <IconChip icon={<Inbox />} tint="brand" />,
    });

  // Last, and gone for good once hidden: being open is a fair choice, but it should be a known one.
  if (!locked && !isPrivateAddress(window.location.hostname))
    alerts.push({
      key: "lock",
      about: "open",
      href: "/settings?tab=security",
      lead: "No PIN",
      rest: "set",
      detail: "Anyone can open this app",
      glyph: <IconChip icon={<LockOpen />} tint="brand" />,
    });

  return alerts;
}

/** This computer or a home network, where nobody outside can reach the app. */
function isPrivateAddress(host: string) {
  return /^(localhost|.*\.local(host)?|127\..*|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|\[?::1\]?)$/.test(host);
}

function share(budget: DashboardData["budgets"][number]) {
  const allocated = Number(budget.allocated);
  return allocated > 0 ? Number(budget.spent) / allocated : 1;
}

const STORE = "finarc:hidden-alerts";

/** The alerts still to show, with dismissals remembered on this device until the alert changes. */
export function useAttention(data?: DashboardData) {
  const all = useAlerts(data);
  const [hidden, setHidden] = React.useState<Record<string, string> | null>(null);

  React.useEffect(() => {
    try {
      setHidden(JSON.parse(window.localStorage.getItem(STORE) ?? "{}") ?? {});
    } catch {
      setHidden({});
    }
  }, []);

  const save = (next: Record<string, string>) => {
    setHidden(next);
    try {
      window.localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Storage can be unavailable; it stays hidden until the page reloads.
    }
  };

  const alerts = hidden ? all.filter((a) => hidden[a.key] !== a.about) : [];
  return {
    alerts,
    dismiss: (alert: Alert) => save({ ...hidden, [alert.key]: alert.about }),
  };
}

export type Attention = ReturnType<typeof useAttention>;

/**
 * The same alerts on phones: whole sentences under the first card, where there
 * is room for them, instead of a squeezed deck beside the greeting.
 */
export function AttentionList({ alerts, dismiss, className }: Attention & { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {alerts.length > 0 ? (
        <motion.ul
          key="list"
          aria-label="Needs your attention"
          exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0, marginTop: "-1rem" }}
          transition={{ duration: 0.24, ease: [0.4, 0, 0.2, 1] }}
          className={cn("surface overflow-hidden", className)}
        >
          <AnimatePresence initial={false}>
            {alerts.map((alert) => (
              <motion.li
                key={alert.key}
                exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0, x: 60 }}
                transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
                className="flex items-center overflow-hidden [&+li]:border-t [&+li]:border-border/70"
              >
                <Link
                  href={alert.href}
                  className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3.5 py-2.5 pl-5 outline-none active:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span aria-hidden className="grid w-9 shrink-0 place-items-center [&_svg]:max-w-full">
                    {alert.glyph}
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold tracking-tight">
                      {alert.lead} {alert.rest}
                    </span>
                    <span className="mt-1 block truncate text-xs text-muted-foreground">{alert.detail}</span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    dismiss(alert);
                  }}
                  aria-label={`Dismiss: ${alert.lead} ${alert.rest}`}
                  className="grid h-16 w-12 shrink-0 place-items-center text-muted-foreground outline-none transition-colors active:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      ) : null}
    </AnimatePresence>
  );
}

/** Wider screens: a small deck beside the greeting, one in front, the rest tucked behind it. */
export function AttentionDeck({ alerts, dismiss }: Attention) {
  const reduce = useReducedMotion();
  const [front, setFront] = React.useState<string | null>(null);
  const dragged = React.useRef(false);
  if (alerts.length === 0) return null;

  const start = Math.max(
    0,
    alerts.findIndex((a) => a.key === front),
  );
  const deck = alerts.map((_, i) => alerts[(start + i) % alerts.length]);
  const many = deck.length > 1;
  const next = () => {
    haptic("tap");
    setFront(deck[1].key);
  };

  return (
    <div
      role="group"
      aria-label="Needs your attention"
      className={cn("relative h-14 w-[300px] shrink-0 max-md:hidden", many && (deck.length > 2 ? "mb-3" : "mb-1.5"))}
    >
      <AnimatePresence initial={false}>
        {deck.slice(0, 3).map((alert, depth) => (
          <motion.div
            key={alert.key}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.86 }}
            animate={{ opacity: 1, x: 0, y: depth * 6, scale: 1 - depth * 0.06 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: 90, transition: { duration: 0.18 } }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            style={{ zIndex: 3 - depth, transformOrigin: "50% 100%" }}
            drag={depth === 0 && many && !reduce ? "x" : false}
            dragSnapToOrigin
            dragElastic={0.5}
            dragConstraints={{ left: 0, right: 0 }}
            onDragStart={() => {
              dragged.current = true;
            }}
            onDragEnd={(_, info) => {
              if (Math.abs(info.offset.x) > 44 || Math.abs(info.velocity.x) > 400) next();
              setTimeout(() => {
                dragged.current = false;
              }, 0);
            }}
            aria-hidden={depth > 0 || undefined}
            className={cn(
              "absolute inset-0 flex items-center rounded-[20px]",
              // Each card further back is a step darker, so the edges read as a deck.
              [
                "bg-card shadow-card",
                "bg-[color-mix(in_srgb,hsl(var(--card)),hsl(var(--foreground))_9%)]",
                "bg-[color-mix(in_srgb,hsl(var(--card)),hsl(var(--foreground))_18%)]",
              ][depth],
              depth > 0 && "pointer-events-none",
            )}
          >
            {depth === 0 ? (
              <>
                <Link
                  href={alert.href}
                  draggable={false}
                  onClick={(e) => {
                    if (dragged.current) e.preventDefault();
                  }}
                  className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-[20px] pl-3.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span aria-hidden className="grid w-10 shrink-0 place-items-center [&_svg]:max-w-full">
                    {alert.glyph}
                  </span>
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block truncate text-sm font-semibold tracking-tight">
                      {alert.lead} {alert.rest}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{alert.detail}</span>
                  </span>
                </Link>
                {many ? (
                  <button
                    type="button"
                    onClick={next}
                    aria-label={`Next alert, ${start + 1} of ${alerts.length}`}
                    className="tabular inline-flex h-7 shrink-0 items-center rounded-full bg-muted px-2.5 text-xs font-medium text-muted-foreground outline-none transition-[color,transform] hover:text-foreground active:scale-90 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {start + 1}/{alerts.length}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    if (many) setFront(deck[1].key);
                    dismiss(alert);
                  }}
                  aria-label={`Dismiss: ${alert.lead} ${alert.rest}`}
                  className="grid h-14 w-10 shrink-0 place-items-center rounded-r-[20px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" aria-hidden />
                </button>
              </>
            ) : null}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** The next seven days as bars; the days something falls due stand tall. */
function WeekGlyph({ days }: { days: number[] }) {
  const marked = new Set(days.map((d) => Math.min(6, Math.max(0, d))));
  return (
    <svg width="40" height="28" viewBox="0 0 40 28">
      {Array.from({ length: 7 }, (_, i) => {
        const h = marked.has(i) ? 26 : 9;
        return (
          <rect
            key={i}
            x={i * 6}
            y={27 - h}
            width="4"
            height={h}
            rx="2"
            fill={marked.has(i) ? TINTS.coral.fill : "hsl(var(--foreground) / 0.14)"}
          />
        );
      })}
    </svg>
  );
}

/** A budget as a ring: nearly closed when close to the limit, on a second lap once over it. */
export function LapGlyph({ share: used, tint }: { share: number; tint: Tint }) {
  const over = used > 1;
  const lap = over ? Math.min(0.92, Math.max(0.12, used - 1)) : Math.max(0.04, used);
  const color = TINTS[tint].fill;
  const arc = { cx: 18, cy: 18, r: 14, fill: "none", pathLength: 1, strokeLinecap: "round" as const };
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90">
      <circle
        {...arc}
        stroke={over ? color : "hsl(var(--foreground) / 0.1)"}
        strokeOpacity={over ? 0.28 : 1}
        strokeWidth="5"
      />
      <circle {...arc} stroke={color} strokeWidth="5" strokeDasharray={`${lap} 1`} />
    </svg>
  );
}
