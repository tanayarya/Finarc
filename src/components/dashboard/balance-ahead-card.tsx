"use client";

import * as React from "react";
import Link from "next/link";
import useSWR from "swr";
import { Waves } from "lucide-react";
import type { BalanceForecast } from "@/lib/services/balance-forecast";
import { Amount, Masked, useMoney, usePrivacy } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Segmented } from "@/components/kit/segmented";
import { Tide, type TideDay } from "@/components/charts/tide";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

const RANGES = [
  { value: "1M", label: "1M", days: 30 },
  { value: "3M", label: "3M", days: 90 },
] as const;
type Range = (typeof RANGES)[number]["value"];

/** "2026-12-25" → "Dec 25", read as a plain calendar day. */
const dayLabel = (key: string) =>
  new Date(`${key}T00:00:00.000Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Where the cash balance is heading, from what is scheduled and what is usually spent. */
export function BalanceAheadCard({ index = 0, className }: { index?: number; className?: string }) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const { data, error } = useSWR<BalanceForecast>("/api/commitments/balance");
  const [range, setRange] = React.useState<Range>("3M");
  const [active, setActive] = React.useState<number | null>(null);

  const view = React.useMemo(() => {
    if (!data || data.days.length === 0) return null;
    const ahead = RANGES.find((r) => r.value === range)!.days;
    const history = data.history.slice(-(range === "1M" ? 15 : 46));
    const coming = data.days.slice(1, ahead + 1);
    // Today's level already counts what is still scheduled for today.
    const today = data.days[0];
    const byDay = new Map<string, { moneyIn: number; moneyOut: number }>();
    for (const e of data.events) {
      const row = byDay.get(e.date) ?? { moneyIn: 0, moneyOut: 0 };
      if (e.amount > 0) row.moneyIn += e.amount;
      else row.moneyOut -= e.amount;
      byDay.set(e.date, row);
    }
    const none = { moneyIn: 0, moneyOut: 0 };
    const days: TideDay[] = [
      ...history.slice(0, -1).map((p) => ({
        key: p.date,
        label: dayLabel(p.date),
        level: p.balance,
        ceiling: p.balance,
        ...none,
      })),
      ...[today, ...coming].map((d) => ({
        key: d.date,
        label: dayLabel(d.date),
        level: d.expected,
        ceiling: d.planned,
        ...(byDay.get(d.date) ?? none),
      })),
    ];
    const todayIndex = history.length - 1;
    let lowIndex = todayIndex;
    for (let i = todayIndex; i < days.length; i += 1) if (days[i].level < days[lowIndex].level) lowIndex = i;
    const short = days.findIndex((d, i) => i >= todayIndex && d.level < 0);
    return { days, todayIndex, lowIndex, short, end: days[days.length - 1] };
  }, [data, range]);

  // An extra on the page: if it can't load, the rest of the dashboard stands on its own.
  if (error && !data) return null;
  if (!data || !view) {
    return (
      <WidgetCard index={index} label="Balance ahead" className={className}>
        <div className="shimmer h-9 w-44 rounded-full" />
        <div className="shimmer mt-6 h-[300px] rounded-2xl" />
      </WidgetCard>
    );
  }

  // A new account with no money and nothing scheduled has nothing to look ahead to.
  if (data.events.length === 0 && view.days.every((d) => d.level === 0)) return null;

  // Money but nothing planned and no usual spending: the line would only run flat.
  if (data.events.length === 0 && data.everydayMonthly === 0) {
    return (
      <WidgetCard index={index} label="Balance ahead" className={className}>
        <WidgetHeader icon={<Waves />} tint="sky" title="Balance ahead" subtitle="The next 3 months" />
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<Waves />}
          title="Nothing planned yet"
          description="Add your salary, rent or other regular items, and this shows where your balance is heading."
          action={
            <Button asChild variant="outline" size="sm" className="rounded-full">
              <Link href="/recurring">Add a regular item</Link>
            </Button>
          }
          className="mt-2"
        />
      </WidgetCard>
    );
  }

  const point = active !== null ? view.days[active] : null;
  const low = view.days[view.lowIndex];
  const short = view.short >= 0 ? view.days[view.short] : null;
  const shown = data.events.filter((e) => (point ? e.date === point.key : e.date > view.days[view.todayIndex].key));
  const events = point ? shown : shown.slice(0, 4);
  const past = active !== null && active < view.todayIndex;

  return (
    <WidgetCard index={index} label="Balance ahead" className={className}>
      <WidgetHeader
        icon={<Waves />}
        tint="sky"
        title="Balance ahead"
        subtitle={range === "1M" ? "The next month" : "The next 3 months"}
        action={
          <Segmented
            size="sm"
            label="How far ahead"
            value={range}
            onChange={(v) => {
              setRange(v);
              setActive(null);
            }}
            options={RANGES.map(({ value, label }) => ({ value, label }))}
          />
        }
      />

      <div className="mt-5 grid gap-x-8 gap-y-5 @3xl:grid-cols-[230px_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col">
          <p className="text-xs text-muted-foreground">
            {point
              ? `${point.label} · ${past ? "was" : "expected"}`
              : short
                ? "Runs out around"
                : "Lowest it should get"}
          </p>
          {!point && short ? (
            <p className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em] text-negative">
              {short.label}
            </p>
          ) : (
            <Amount
              value={point ? point.level : low.level}
              delay={0.2}
              className={cn(
                "mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]",
                (point ? point.level : low.level) < 0 && "text-negative",
              )}
            />
          )}
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {point ? (
              past ? (
                "Balance at the end of the day"
              ) : point.ceiling - point.level > 1 ? (
                <>
                  <Masked className="tabular font-medium text-foreground">{money.compact(point.ceiling)}</Masked> with only
                  scheduled items
                </>
              ) : (
                "After what is scheduled"
              )
            ) : short ? (
              <>
                Down to <Masked className="tabular font-medium text-negative">{money.compact(low.level)}</Masked> by{" "}
                {low.label}
              </>
            ) : view.lowIndex === view.days.length - 1 ? (
              `On ${low.label}, the last day shown`
            ) : (
              <>
                {view.lowIndex === view.todayIndex ? "That is today" : `On ${low.label}`}, then{" "}
                <Masked className="tabular font-medium text-foreground">{money.compact(view.end.level)}</Masked> by{" "}
                {view.end.label}
              </>
            )}
          </p>

          <p className="mt-5 text-[11px] font-medium text-muted-foreground">
            {point ? (past ? "" : `On ${point.label}`) : "Next up"}
          </p>
          {/* Fixed room on wide cards, so reading along the chart never moves it. */}
          <ul className="mt-1.5 space-y-1.5 @3xl:min-h-[104px]">
            {events.map((e, i) => (
              <li key={`${e.date}-${e.name}-${i}`} className="flex items-center gap-2 text-xs">
                <span
                  aria-hidden
                  className={cn("h-1.5 w-1.5 shrink-0 rounded-full", e.amount > 0 ? "bg-positive-fill" : "bg-negative-fill")}
                />
                {point ? null : (
                  <span className="tabular w-11 shrink-0 text-muted-foreground">{dayLabel(e.date)}</span>
                )}
                <span className="min-w-0 flex-1 truncate">
                  {e.name}
                  {e.usual ? <span className="text-muted-foreground"> (usual bill)</span> : null}
                </span>
                <Masked className={cn("tabular shrink-0 font-medium", e.amount > 0 && "text-positive")}>
                  {`${e.amount > 0 ? "+" : "−"}${money.compact(Math.abs(e.amount))}`}
                </Masked>
              </li>
            ))}
            {events.length === 0 && !past ? (
              <li className="text-xs text-muted-foreground">
                {point ? "Nothing scheduled" : "Nothing scheduled yet. Recurring items and dues show up here."}
              </li>
            ) : null}
          </ul>
        </div>

        <Tide
          days={view.days}
          todayIndex={view.todayIndex}
          lowIndex={view.lowIndex}
          activeIndex={active}
          onActiveChange={setActive}
          formatAxis={(v) => (hidden ? "••" : money.compact(v))}
          lowLabel={hidden ? `Lowest · ${low.label}` : `Lowest ${money.compact(low.level)} · ${low.label}`}
          describe={(d) =>
            `${d.label}: ${hidden ? "amount hidden" : money.format(d.level)}${
              !hidden && d.moneyIn > 0 ? `, ${money.format(d.moneyIn)} in` : ""
            }${!hidden && d.moneyOut > 0 ? `, ${money.format(d.moneyOut)} out` : ""}`
          }
          delay={0.25}
          label="Cash balance, recent and expected"
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded-full bg-[hsl(var(--viz-6))]" aria-hidden /> Balance
        </span>
        {data.everydayMonthly > 0 || data.events.some((e) => e.usual) ? (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-2.5 w-3.5 rounded-sm"
              style={{
                background:
                  "repeating-linear-gradient(45deg, hsl(var(--viz-6) / 0.45) 0 1.5px, transparent 1.5px 4px)",
              }}
              aria-hidden
            />
            Everyday spending at your usual pace
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-positive-fill" aria-hidden /> Money in
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-negative-fill" aria-hidden /> Money out
        </span>
      </div>
    </WidgetCard>
  );
}
