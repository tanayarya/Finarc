"use client";

import * as React from "react";
import Link from "next/link";
import useSWR from "swr";
import { AnimatePresence, motion } from "motion/react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CreditCard, FileText, HandCoins, Repeat } from "lucide-react";
import type { BillEvent, BillsCalendar, BillStatus } from "@/lib/finance/bills-calendar";
import { Masked, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* ── Month keys (YYYY-MM) and day keys (YYYY-MM-DD), no time zones involved ── */

function monthKeyOf(dayKey: string) {
  return dayKey.slice(0, 7);
}
function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function daysIn(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** 0 = Monday … 6 = Sunday for the 1st of the month. */
function leadingBlanks(month: string) {
  const [y, m] = month.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
}
function dayKey(month: string, day: number) {
  return `${month}-${String(day).padStart(2, "0")}`;
}
function label(key: string, opts: Intl.DateTimeFormatOptions) {
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d ?? 1)));
}
/** Today's day key in the finance time zone (the server's day keys use the same zone). */
function todayKey() {
  const shifted = new Date(Date.now() + 5.5 * 3_600_000);
  return shifted.toISOString().slice(0, 10);
}

/* ── How each item looks ─────────────────────────────────────────────────── */

function toneOf(e: BillEvent): Tint {
  if (e.status === "overdue" || e.status === "partial") return "negative";
  if (e.kind === "card") return "violet";
  if (e.kind === "due") return "amber";
  if (e.kind === "statement") return "neutral";
  if (e.direction === "in") return "positive";
  if (e.direction === "move") return "neutral";
  return "sky";
}

const DOT: Record<Tint, string> = {
  brand: "bg-brand",
  violet: "bg-viz-2",
  pink: "bg-viz-3",
  amber: "bg-viz-4",
  teal: "bg-viz-5",
  sky: "bg-viz-6",
  coral: "bg-viz-7",
  lime: "bg-viz-8",
  positive: "bg-positive-fill",
  negative: "bg-negative-fill",
  caution: "bg-caution-fill",
  neutral: "bg-muted-foreground/60",
};

function iconOf(e: BillEvent) {
  if (e.kind === "card") return <CreditCard />;
  if (e.kind === "due") return <HandCoins />;
  if (e.kind === "statement") return <FileText />;
  return <Repeat />;
}

function statusText(e: BillEvent): string {
  const map: Record<BillStatus, string> = {
    done: e.kind === "due" ? "Settled" : e.direction === "in" ? "Received" : e.kind === "card" ? "Paid" : "Recorded",
    scheduled: "Scheduled",
    pending: "Not recorded yet",
    due: "Due",
    overdue: "Overdue",
    partial: "Part paid",
    clear: "Nothing due",
    estimate: "Estimate",
    info: "Statement",
  };
  return map[e.status];
}

const STATUS_TONE: Partial<Record<BillStatus, string>> = {
  done: "bg-positive-fill/15 text-positive",
  due: "bg-caution-fill/15 text-caution",
  estimate: "bg-muted text-muted-foreground",
  overdue: "bg-negative-fill/10 text-negative",
  partial: "bg-negative-fill/10 text-negative",
  pending: "bg-caution-fill/15 text-caution",
};

/* ── Month and year, each a list, so any month is two taps away ──────────── */

const JUMP_YEARS = 10;

function MonthJump({
  month,
  thisYear,
  onJump,
}: {
  month: string;
  thisYear: number;
  onJump: (month: string) => void;
}) {
  const [year, number] = month.split("-");
  const first = Math.min(thisYear - JUMP_YEARS, Number(year));
  const last = Math.max(thisYear + JUMP_YEARS, Number(year));
  const years = Array.from({ length: last - first + 1 }, (_, i) => `${first + i}`);
  const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0"));
  return (
    <span className="-ml-1.5 flex items-center gap-0.5">
      <JumpList
        label="Month"
        value={number}
        options={months.map((m) => ({ value: m, label: label(`2000-${m}-01`, { month: "long" }) }))}
        onChange={(m) => onJump(`${year}-${m}`)}
      />
      <JumpList
        label="Year"
        value={year}
        options={years.map((y) => ({ value: y, label: y }))}
        onChange={(y) => onJump(`${y}-${number}`)}
      />
    </span>
  );
}

/** The browser's own list lies unseen over its label, as in the date calendar, so phones open their own picker. */
function JumpList({
  label: name,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <span className="relative inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-accent [&:has(select:focus-visible)]:ring-2 [&:has(select:focus-visible)]:ring-ring">
      <span>{options.find((o) => o.value === value)?.label}</span>
      <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
      <select
        aria-label={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer appearance-none bg-popover text-base text-popover-foreground opacity-0"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/* ── Card ─────────────────────────────────────────────────────────────────── */

export function BillsCalendarCard({ index = 0, className }: { index?: number; className?: string }) {
  const money = useMoney();
  const today = React.useMemo(todayKey, []);
  const [month, setMonth] = React.useState(() => monthKeyOf(today));
  const [selected, setSelected] = React.useState<string>(today);
  const { data, isLoading } = useSWR<BillsCalendar>(`/api/bills/calendar?month=${month}`, { keepPreviousData: true });
  const cells = React.useRef<Array<HTMLButtonElement | null>>([]);

  const fresh = data?.month === month ? data : undefined;
  const byDay = React.useMemo(() => {
    const map = new Map<string, BillEvent[]>();
    for (const e of fresh?.events ?? []) {
      const list = map.get(e.date) ?? [];
      list.push(e);
      map.set(e.date, list);
    }
    return map;
  }, [fresh]);

  const count = daysIn(month);
  const blanks = leadingBlanks(month);
  const selectedDay = monthKeyOf(selected) === month ? Number(selected.slice(8)) : null;
  const focusDay = selectedDay ?? (monthKeyOf(today) === month ? Number(today.slice(8)) : 1);

  const go = (by: number) => show(shiftMonth(month, by));
  const show = (next: string) => {
    setMonth(next);
    setSelected(monthKeyOf(today) === next ? today : dayKey(next, 1));
  };

  const onGridKey = (e: React.KeyboardEvent, day: number) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: number | null = null;
    if (e.key in moves) next = day + moves[e.key];
    else if (e.key === "Home") next = day - ((blanks + day - 1) % 7);
    else if (e.key === "End") next = day + (6 - ((blanks + day - 1) % 7));
    if (next == null) return;
    e.preventDefault();
    if (next < 1) {
      go(-1);
      return;
    }
    if (next > count) {
      go(1);
      return;
    }
    setSelected(dayKey(month, next));
    cells.current[next]?.focus();
  };

  const dayEvents = byDay.get(selected) ?? [];
  const upcoming = (fresh?.events ?? []).filter(
    (e) => e.date > selected && e.status !== "done" && e.status !== "info" && e.status !== "clear",
  );

  return (
    <WidgetCard index={index} label="Bills calendar" className={className}>
      <WidgetHeader
        icon={<CalendarDays />}
        tint="amber"
        title="Bills calendar"
        subtitle="Recurring payments, card bills and dues"
        action={
          <div className="flex items-center gap-1">
            {monthKeyOf(today) !== month ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 rounded-full px-3 text-xs"
                onClick={() => {
                  setMonth(monthKeyOf(today));
                  setSelected(today);
                }}
              >
                Today
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => go(-1)}
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => go(1)}
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h4 className="text-lg font-semibold tracking-[-0.02em]" aria-live="polite">
          <MonthJump month={month} thisYear={Number(today.slice(0, 4))} onJump={show} />
        </h4>
        <dl className="grid grid-cols-3 gap-x-5">
          {[
            { k: "Going out", v: fresh?.totals.out },
            { k: "Still to pay", v: fresh?.totals.outstanding, tone: "text-caution" },
            { k: "Coming in", v: fresh?.totals.in, tone: "text-positive" },
          ].map((f) => (
            <div key={f.k} className="min-w-0">
              <dt className="text-[11px] text-muted-foreground">{f.k}</dt>
              <dd className={cn("tabular truncate text-sm font-semibold", f.v ? f.tone : undefined)}>
                {f.v == null ? "…" : <Masked>{money.compact(f.v)}</Masked>}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 grid gap-5 @3xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Month grid */}
        <div className={cn("min-w-0 transition-opacity", isLoading || !fresh ? "opacity-60" : "opacity-100")}>
          <div
            className="grid grid-cols-7 gap-1 pb-1.5 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground"
            aria-hidden
          >
            {WEEKDAYS.map((d) => (
              <span key={d}>
                <span className="@md:hidden">{d[0]}</span>
                <span className="hidden @md:inline">{d}</span>
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1" role="group" aria-label="Days of the month">
            {Array.from({ length: blanks }).map((_, i) => (
              <span key={`b${i}`} aria-hidden />
            ))}
            {Array.from({ length: count }, (_, i) => i + 1).map((day) => {
              const key = dayKey(month, day);
              const items = byDay.get(key) ?? [];
              const isToday = key === today;
              const isSelected = key === selected;
              const past = key < today;
              const overdue = items.some((e) => e.status === "overdue" || e.status === "partial");
              return (
                <button
                  key={key}
                  ref={(el) => {
                    cells.current[day] = el;
                  }}
                  type="button"
                  tabIndex={day === focusDay ? 0 : -1}
                  onClick={() => setSelected(key)}
                  onKeyDown={(e) => onGridKey(e, day)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? "date" : undefined}
                  aria-label={`${label(key, { weekday: "long", month: "long", day: "numeric" })}${
                    items.length ? `, ${items.length} item${items.length === 1 ? "" : "s"}` : ", nothing scheduled"
                  }${overdue ? ", overdue" : ""}`}
                  className={cn(
                    "relative flex min-h-[46px] min-w-0 flex-col rounded-xl border p-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring @2xl:min-h-[78px]",
                    isSelected
                      ? "border-foreground/70 bg-muted"
                      : items.length
                        ? "border-border bg-card hover:bg-muted/60"
                        : "border-transparent hover:bg-muted/50",
                  )}
                >
                  <span
                    className={cn(
                      "tabular grid h-5 min-w-5 place-items-center self-start rounded-full px-1 text-[11px] font-semibold leading-none",
                      isToday ? "bg-foreground text-background" : past ? "text-muted-foreground" : "text-foreground",
                    )}
                  >
                    {day}
                  </span>
                  {/* Narrow: coloured dots. Wide: the first two items by name. */}
                  {items.length ? (
                    <>
                      <span className="mt-auto flex flex-wrap gap-0.5 @2xl:hidden" aria-hidden>
                        {items.slice(0, 4).map((e) => (
                          <span
                            key={e.id}
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              e.kind === "statement" ? "border border-muted-foreground bg-transparent" : DOT[toneOf(e)],
                              e.status === "done" && "opacity-45",
                            )}
                          />
                        ))}
                      </span>
                      <span className="mt-1 hidden min-w-0 flex-col gap-0.5 @2xl:flex" aria-hidden>
                        {items.slice(0, 2).map((e) => (
                          <span
                            key={e.id}
                            className={cn(
                              "flex min-w-0 items-center gap-1 text-[10px] leading-tight",
                              e.status === "done" ? "text-muted-foreground" : "text-foreground",
                            )}
                          >
                            <span
                              className={cn(
                                "h-1.5 w-1.5 shrink-0 rounded-full",
                                e.kind === "statement" ? "border border-muted-foreground" : DOT[toneOf(e)],
                              )}
                            />
                            <span
                              className={cn(
                                "truncate",
                                e.status === "done" && "line-through decoration-muted-foreground/40",
                              )}
                            >
                              {e.title}
                            </span>
                          </span>
                        ))}
                        {items.length > 2 ? (
                          <span className="text-[10px] text-muted-foreground">+{items.length - 2} more</span>
                        ) : null}
                      </span>
                    </>
                  ) : null}
                </button>
              );
            })}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground" aria-hidden>
            {[
              { l: "Card bill", c: "bg-viz-2" },
              { l: "Due", c: "bg-viz-4" },
              { l: "Recurring", c: "bg-viz-6" },
              { l: "Income", c: "bg-positive-fill" },
              { l: "Overdue", c: "bg-negative-fill" },
            ].map((x) => (
              <li key={x.l} className="flex items-center gap-1.5">
                <span className={cn("h-2 w-2 rounded-full", x.c)} />
                {x.l}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full border border-muted-foreground" />
              Statement date
            </li>
          </ul>
        </div>

        {/* Agenda for the selected day */}
        <div className="min-w-0">
          <div className="flex items-baseline justify-between gap-3">
            <h4 className="text-sm font-semibold">
              {label(selected, { weekday: "short", month: "short", day: "numeric" })}
            </h4>
            {selected === today ? <span className="text-[11px] text-muted-foreground">Today</span> : null}
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={`${month}-${selected}-${fresh ? "y" : "n"}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {!fresh ? (
                <div className="shimmer mt-3 h-24 rounded-2xl" />
              ) : dayEvents.length ? (
                <ul className="-mx-2 mt-2 space-y-0.5">
                  {dayEvents.map((e) => (
                    <EventRow key={e.id} event={e} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 rounded-2xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
                  Nothing scheduled on this day.
                </p>
              )}
              {fresh && upcoming.length ? (
                <>
                  <h5 className="mt-5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    Later this month
                  </h5>
                  <ul className="-mx-2 mt-1 space-y-0.5">
                    {upcoming.slice(0, 5).map((e) => (
                      <EventRow key={e.id} event={e} showDate />
                    ))}
                  </ul>
                  {upcoming.length > 5 ? (
                    <p className="mt-1 px-0 text-[11px] text-muted-foreground">
                      +{upcoming.length - 5} more this month
                    </p>
                  ) : null}
                </>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </WidgetCard>
  );
}

function EventRow({ event: e, showDate = false }: { event: BillEvent; showDate?: boolean }) {
  const money = useMoney();
  const sign = e.direction === "in" ? "+" : e.direction === "out" ? "−" : "";
  const body = (
    <>
      <IconChip icon={iconOf(e)} tint={toneOf(e)} size="sm" />
      <div className="min-w-0 flex-1">
        <p className={cn("truncate text-sm font-medium", e.status === "done" && "text-muted-foreground")}>{e.title}</p>
        <p className="truncate text-[11px] text-muted-foreground">
          {showDate ? `${label(e.date, { month: "short", day: "numeric" })} · ` : ""}
          {e.subtitle ?? statusText(e)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {e.amount != null ? (
          <Masked
            className={cn(
              "tabular text-sm font-semibold",
              e.direction === "in" && "text-positive",
              e.status === "done" && "text-muted-foreground",
            )}
          >
            {`${sign}${money.format(e.amount)}`}
          </Masked>
        ) : null}
        <span
          className={cn(
            "inline-flex h-5 items-center rounded-full px-2 text-[10px] font-semibold",
            STATUS_TONE[e.status] ?? "bg-muted text-muted-foreground",
          )}
        >
          {statusText(e)}
        </span>
      </div>
    </>
  );
  const rowClass = "flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60";
  return (
    <li>
      {e.href ? (
        <Link href={e.href} className={cn(rowClass, "outline-none focus-visible:ring-2 focus-visible:ring-ring")}>
          {body}
        </Link>
      ) : (
        <div className={rowClass}>{body}</div>
      )}
    </li>
  );
}
