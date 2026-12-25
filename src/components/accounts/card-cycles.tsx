"use client";

import * as React from "react";
import useSWR from "swr";
import { format } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import { CalendarClock, Gauge, Pencil, ReceiptText } from "lucide-react";
import type { CardReport, StatementRow, StatementStatus } from "@/lib/finance/card-cycles";
import { Amount, Masked, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Meter } from "@/components/charts/meter";
import { ThresholdArea } from "@/components/charts/threshold-area";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

const GUIDE = 0.3;

/** The card report for one credit card (statements, status, utilisation trend). */
export function useCardReport(accountId: string) {
  return useSWR<CardReport>(`/api/credit-cards/${accountId}/cycles`);
}

function ordinal(day: number) {
  const tail =
    day % 100 >= 11 && day % 100 <= 13
      ? "th"
      : (({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[day % 10] ?? "th");
  return `${day}${tail}`;
}

const STATUS: Record<StatementStatus, { tone: string; dot: string }> = {
  clear: { tone: "bg-muted text-muted-foreground", dot: "bg-muted-foreground/60" },
  paid: { tone: "bg-positive-fill/15 text-positive", dot: "bg-positive-fill" },
  due: { tone: "bg-caution-fill/15 text-caution", dot: "bg-caution-fill" },
  partial: { tone: "bg-caution-fill/15 text-caution", dot: "bg-caution-fill" },
  missed: { tone: "bg-negative-fill/10 text-negative", dot: "bg-negative-fill" },
};

function statusText(s: Pick<StatementRow, "status" | "daysToDue">) {
  switch (s.status) {
    case "clear":
      return "Nothing due";
    case "paid":
      return "Paid";
    case "due":
      return s.daysToDue === 0 ? "Due today" : `Due in ${s.daysToDue}d`;
    case "partial":
      return "Part paid";
    case "missed":
      return "Unpaid";
  }
}

function StatusChip({ row }: { row: Pick<StatementRow, "status" | "daysToDue"> }) {
  const style = STATUS[row.status];
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold",
        style.tone,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} aria-hidden />
      {statusText(row)}
    </span>
  );
}

/* ── Statements ───────────────────────────────────────────────────────────── */

export function StatementsCard({
  accountId,
  onEdit,
  index = 0,
  className,
}: {
  accountId: string;
  onEdit?: () => void;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { data } = useCardReport(accountId);
  const [showAll, setShowAll] = React.useState(false);

  const configured = !!data?.statementDay && !!data?.dueDay;
  const latest = data?.statements[0];
  const rows = data ? data.statements.slice(0, showAll ? 12 : 6) : [];
  const cycle = data?.current;

  return (
    <WidgetCard index={index} label="Statements" className={className}>
      <WidgetHeader
        icon={<ReceiptText />}
        tint="violet"
        title="Statements"
        subtitle={
          configured
            ? `Closes on the ${ordinal(data!.statementDay!)} · due on the ${ordinal(data!.dueDay!)}`
            : "Each statement and whether it was paid"
        }
      />

      {!data ? (
        <div className="shimmer mt-5 h-[320px] rounded-2xl" />
      ) : !configured ? (
        <EmptyState
          bare
          size="compact"
          art="cards"
          icon={<CalendarClock />}
          title="Add the statement and due days"
          description="Set them on this card to see every statement, what was due and whether it was paid on time."
          action={
            onEdit ? (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={onEdit}>
                <Pencil className="h-3.5 w-3.5" /> Edit card
              </Button>
            ) : undefined
          }
          className="mt-4"
        />
      ) : (
        <>
          {cycle ? (
            <div className="mt-5 rounded-2xl bg-muted/50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">
                    This cycle · {format(new Date(cycle.start), "MMM d")} – {format(new Date(cycle.close), "MMM d")}
                  </p>
                  <Amount
                    value={cycle.spend}
                    notation="standard"
                    delay={0.25}
                    className="mt-0.5 text-2xl font-semibold tracking-[-0.025em]"
                  />
                  <p className="text-[11px] text-muted-foreground">spent so far</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="tabular text-sm font-semibold">
                    {cycle.daysLeft === 0 ? "Closes today" : `${cycle.daysLeft} days left`}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Due {format(new Date(cycle.due), "MMM d")}</p>
                </div>
              </div>
              <Meter
                className="mt-3"
                value={(cycle.length - cycle.daysLeft) / cycle.length}
                color="hsl(var(--viz-2))"
                label="How far through this statement cycle"
                delay={0.3}
              />
            </div>
          ) : null}

          {latest && (latest.status === "due" || latest.status === "missed" || latest.status === "partial") ? (
            <p
              className={cn(
                "mt-3 rounded-2xl px-4 py-3 text-xs",
                latest.status === "missed" ? "bg-negative-fill/10 text-negative" : "bg-caution-fill/15 text-caution",
              )}
            >
              <Masked className="tabular font-semibold">{money.format(latest.remaining)}</Masked>{" "}
              {latest.status === "due"
                ? `from the ${latest.label} statement is due ${
                    latest.daysToDue === 0 ? "today" : `on ${format(new Date(latest.due), "MMM d")}`
                  }.`
                : `from the ${latest.label} statement was due on ${format(new Date(latest.due), "MMM d")} and is still unpaid.`}
            </p>
          ) : null}

          {rows.length === 0 ? (
            <p className="mt-4 text-xs text-muted-foreground">
              No statements yet. The first one closes on{" "}
              {cycle ? format(new Date(cycle.close), "MMM d") : "the statement day"}.
            </p>
          ) : (
            <ol className="-mx-2 mt-4 space-y-0.5" aria-label="Recent statements">
              <AnimatePresence initial={false}>
                {rows.map((s) => (
                  <motion.li
                    key={s.close}
                    layout
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-xl px-2 py-2 transition-colors hover:bg-muted/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.label}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        Closed {format(new Date(s.close), "MMM d")} · due {format(new Date(s.due), "MMM d")}
                        {s.spend > 0 ? (
                          <>
                            {" "}
                            · spent <Masked className="tabular">{money.compact(s.spend)}</Masked>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Masked className="tabular text-sm font-semibold">
                        {money.format(Math.max(0, s.statementBalance))}
                      </Masked>
                      <StatusChip row={s} />
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ol>
          )}
          {data.statements.length > 6 ? (
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 self-start text-xs"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
            >
              {showAll ? "Show fewer" : `Show all ${data.statements.length}`}
            </Button>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}

/* ── Utilisation trend ────────────────────────────────────────────────────── */

export function UtilisationCard({
  accountId,
  index = 0,
  className,
}: {
  accountId: string;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { data } = useCardReport(accountId);
  const [active, setActive] = React.useState<number | null>(null);

  const points = React.useMemo(
    () =>
      (data?.trend ?? [])
        .filter((p) => p.utilisation != null)
        .map((p) => ({
          key: p.date,
          label: p.label,
          value: p.utilisation as number,
          balance: p.balance,
          marked: p.statement,
        })),
    [data],
  );

  const point = active != null ? points[active] : points[points.length - 1];
  const stats = data?.stats;

  return (
    <WidgetCard index={index} label="Utilisation trend" className={className}>
      <WidgetHeader
        icon={<Gauge />}
        tint="sky"
        title="Utilisation trend"
        subtitle={
          data?.limit
            ? `Share of your ${money.compact(data.limit)} limit in use, by day`
            : "Share of your limit in use, by day"
        }
      />

      {!data ? (
        <div className="shimmer mt-5 h-[320px] rounded-2xl" />
      ) : !data.limit || points.length === 0 || !point ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<Gauge />}
          title="Add a credit limit"
          description="With a limit on this card you can see how much of it you use over time."
          className="mt-4"
        />
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{active != null ? point.label : `Today · ${point.label}`}</p>
              <p
                className={cn(
                  "tabular mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em]",
                  point.value > GUIDE && "text-caution",
                )}
              >
                {formatPercent(point.value, point.value < 0.1 ? 1 : 0)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                <Masked className="tabular">{money.format(point.balance)}</Masked> owed
                {point.marked ? " · statement day" : ""}
              </p>
            </div>
            {stats ? (
              <dl className="grid grid-cols-3 gap-x-5 gap-y-1">
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">Average</dt>
                  <dd className="tabular text-sm font-semibold">{formatPercent(stats.average, 1)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">Peak</dt>
                  <dd className="tabular text-sm font-semibold">
                    {formatPercent(stats.peak, 1)}
                    {stats.peakDate && stats.peak > 0 ? (
                      <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                        {format(new Date(stats.peakDate), "MMM d")}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[11px] text-muted-foreground">Days over 30%</dt>
                  <dd className={cn("tabular text-sm font-semibold", stats.daysOver30 > 0 && "text-caution")}>
                    {stats.daysOver30}
                    <span className="text-[11px] font-normal text-muted-foreground"> of {stats.days}</span>
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className="mt-5">
            <ThresholdArea
              points={points}
              threshold={GUIDE}
              thresholdLabel="30% guide"
              height={200}
              activeIndex={active}
              onActiveChange={setActive}
              formatAxis={(v) => formatPercent(v, 0)}
              describe={(p) =>
                `${p.label}: ${formatPercent(p.value, 1)} of the limit in use${p.marked ? ", statement day" : ""}`
              }
              delay={0.3}
              label="Credit utilisation by day"
            />
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-muted-foreground bg-card" aria-hidden />
              Statement date
            </span>
            <span>
              {points.length < 2
                ? "The line fills in day by day. Lenders generally look for usage under 30%."
                : "Lenders generally look for usage under 30% of the limit."}
            </span>
          </p>
        </>
      )}
    </WidgetCard>
  );
}
