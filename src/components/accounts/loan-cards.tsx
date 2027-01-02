"use client";

import * as React from "react";
import useSWR from "swr";
import { addMonths, differenceInCalendarMonths, format, startOfMonth, subDays, subMonths } from "date-fns";
import { CalendarClock, ChartNoAxesColumn } from "lucide-react";
import type { TransactionRow } from "@/hooks/use-data";
import { Hint } from "@/components/kit/hint";
import { Masked, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { ColumnBars } from "@/components/charts/column-bars";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";

/**
 * Loan-only cards. A loan's balance only moves when a payment is recorded, so
 * these look at payments over the last year rather than the page's range:
 * how much went in each month, and when the loan clears at that pace.
 */

const MONTHS = 12;

interface LoanAccount {
  id: string;
  loanStartDate?: string | null;
  loanEndDate?: string | null;
}

export function useLoanPayments(accountId: string) {
  const from = React.useMemo(() => startOfMonth(subMonths(new Date(), MONTHS - 1)), []);
  const query = new URLSearchParams({ accountId, from: from.toISOString(), take: "500" }).toString();
  const { data, isLoading } = useSWR<{ items: TransactionRow[]; total: number }>(`/api/transactions?${query}`);
  return React.useMemo(() => {
    const payments = (data?.items ?? [])
      .filter((t) => t.type === "LOAN_PAYMENT" && t.toAccount?.id === accountId)
      .map((t) => ({ when: new Date(t.occurredAt), amount: Number(t.amount) || 0 }));
    const months = Array.from({ length: MONTHS }, (_, i) => {
      const start = addMonths(from, i);
      const inMonth = payments.filter((p) => p.when >= start && p.when < addMonths(start, 1));
      return {
        key: format(start, "yyyy-MM"),
        label: format(start, "MMM"),
        long: format(start, "MMMM yyyy"),
        total: inMonth.reduce((s, p) => s + p.amount, 0),
        count: inMonth.length,
      };
    });
    return { isLoading: isLoading || !data, payments, months };
  }, [data, isLoading, accountId, from]);
}

/* ── Payments by month ─────────────────────────────────────────────────── */

export function LoanPaymentsCard({ account, className }: { account: LoanAccount; className?: string }) {
  const money = useMoney();
  const { isLoading, months } = useLoanPayments(account.id);
  const [active, setActive] = React.useState<string | null>(null);
  const focus = months.find((m) => m.key === active);
  const paidMonths = months.filter((m) => m.total > 0);
  const total = months.reduce((s, m) => s + m.total, 0);
  const missed = months.slice(0, -1).filter((m, i) => m.total === 0 && months.slice(0, i).some((p) => p.total > 0));

  return (
    <WidgetCard index={6} label="Payments by month" className={className}>
      <WidgetHeader
        icon={<ChartNoAxesColumn />}
        tint="positive"
        title="Payments by month"
        subtitle="What went into this loan over the last year"
      />
      <div className="mt-3 min-h-[20px] text-xs text-muted-foreground" aria-live="polite">
        {focus ? (
          <>
            <span className="font-medium text-foreground">{focus.long}</span> ·{" "}
            <Masked className="tabular font-semibold text-foreground">{money.format(focus.total)}</Masked> ·{" "}
            {focus.count} payment{focus.count === 1 ? "" : "s"}
          </>
        ) : paidMonths.length > 0 ? (
          <Hint hover="Hover a month to read it" touch="Tap a month to read it" />
        ) : null}
      </div>
      <div className="mt-3 flex-1">
        {isLoading ? (
          <div className="shimmer h-[200px] rounded-2xl" />
        ) : paidMonths.length === 0 ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<ChartNoAxesColumn />}
            title="No payments in the last year"
            description="Record a loan payment and each month will show here."
          />
        ) : (
          <ColumnBars
            items={months.map((m) => ({
              key: m.key,
              label: m.label,
              value: m.total,
              description: `${m.long}: ${money.format(m.total)}, ${m.count} payment${m.count === 1 ? "" : "s"}`,
            }))}
            height={180}
            color="hsl(var(--positive-fill))"
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3}
            label="Loan payments by month"
          />
        )}
      </div>
      {!isLoading && paidMonths.length > 0 ? (
        <dl className="mt-auto grid grid-cols-3 gap-3 pt-5">
          <Fact label="Paid this year" value={<Masked>{money.compact(total)}</Masked>} />
          <Fact label="Months paid" value={`${paidMonths.length} of ${MONTHS}`} />
          <Fact
            label="Gaps"
            value={missed.length === 0 ? "None" : `${missed.length} month${missed.length === 1 ? "" : "s"}`}
            tone={missed.length > 0 ? "text-caution" : undefined}
          />
        </dl>
      ) : null}
    </WidgetCard>
  );
}

/* ── Payoff outlook ────────────────────────────────────────────────────── */

export function LoanPayoffCard({
  account,
  balance,
  className,
}: {
  account: LoanAccount;
  balance: number;
  className?: string;
}) {
  const money = useMoney();
  const { isLoading, payments } = useLoanPayments(account.id);
  const today = new Date();

  // Recent pace: payments in the last ~6 months, spread over the months covered.
  const since = subDays(today, 182);
  const recent = payments.filter((p) => p.when >= since);
  const first = payments.reduce<Date | null>((min, p) => (!min || p.when < min ? p.when : min), null);
  const monthsCovered = first ? Math.min(6, Math.max(1, differenceInCalendarMonths(today, first) + 1)) : 0;
  const pace = monthsCovered > 0 ? recent.reduce((s, p) => s + p.amount, 0) / monthsCovered : 0;

  const monthsLeft = balance > 0 && pace > 0 ? Math.ceil(balance / pace) : null;
  const payoff = monthsLeft != null ? addMonths(today, monthsLeft) : null;
  const planned = account.loanEndDate ? new Date(account.loanEndDate) : null;
  const monthsToPlanned = planned ? Math.max(0, differenceInCalendarMonths(planned, today)) : null;
  const needed = monthsToPlanned && balance > 0 ? balance / monthsToPlanned : null;
  const behindBy = payoff && planned ? differenceInCalendarMonths(payoff, planned) : null;

  return (
    <WidgetCard index={7} label="Payoff outlook" className={className}>
      <WidgetHeader
        icon={<CalendarClock />}
        tint="sky"
        title="Payoff outlook"
        subtitle="When it clears at your recent pace"
      />
      {isLoading ? (
        <div className="shimmer mt-5 h-[220px] rounded-2xl" />
      ) : balance <= 0 ? (
        <EmptyState
          bare
          size="compact"
          art="chart"
          icon={<CalendarClock />}
          title="Paid off"
          description="Nothing is left to pay on this loan."
          className="mt-2 flex-1"
        />
      ) : (
        <>
          <div className="mt-5 grid gap-x-8 gap-y-5 @md:grid-cols-2 @md:items-start">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{payoff ? "Debt-free around" : "Debt-free date"}</p>
              <p
                className={cn(
                  "mt-0.5 font-semibold leading-tight",
                  payoff ? "text-[28px] tracking-[-0.03em]" : "text-lg tracking-tight",
                )}
              >
                {payoff ? format(payoff, "MMM yyyy") : "Not enough payments yet"}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {payoff
                  ? `${monthsLeft} month${monthsLeft === 1 ? "" : "s"} to go`
                  : "Record a few monthly payments to see when this loan clears."}
              </p>
              {behindBy != null ? (
                <span
                  className={cn(
                    "mt-3 inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold",
                    behindBy <= 0 ? "bg-positive-fill/15 text-positive" : "bg-caution-fill/15 text-caution",
                  )}
                >
                  {behindBy <= 0
                    ? behindBy < 0
                      ? `${-behindBy} month${behindBy === -1 ? "" : "s"} ahead of plan`
                      : "On plan"
                    : `${behindBy} month${behindBy === 1 ? "" : "s"} behind plan`}
                </span>
              ) : null}
            </div>
            {pace > 0 ? (
              <dl className="min-w-0 space-y-3">
                <PaceBar label="You pay each month" value={pace} most={Math.max(pace, needed ?? 0)} color="hsl(var(--viz-6))" />
                {needed ? (
                  <PaceBar
                    label="Needed to finish on plan"
                    value={needed}
                    most={Math.max(pace, needed)}
                    color="hsl(var(--muted-foreground) / 0.7)"
                    tone={needed > pace * 1.005 ? "text-caution" : undefined}
                  />
                ) : null}
              </dl>
            ) : null}
          </div>
          {payoff ? (
            <PayoffTrack
              className="mt-6"
              start={account.loanStartDate ? new Date(account.loanStartDate) : (first ?? today)}
              today={today}
              payoff={payoff}
              planned={planned}
            />
          ) : null}
          <dl className="mt-auto grid grid-cols-2 gap-3 pt-5">
            <Fact label="Left to pay" value={<Masked>{money.format(balance)}</Masked>} />
            <Fact
              label="Recent payments used"
              value={String(recent.length)}
            />
          </dl>
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
            Based on what&apos;s left in Finarc. Interest isn&apos;t added here, so if your lender charges it on the
            balance, the real date is later.
          </p>
        </>
      )}
    </WidgetCard>
  );
}

function PaceBar({
  label,
  value,
  most,
  color,
  tone,
}: {
  label: string;
  value: number;
  most: number;
  color: string;
  tone?: string;
}) {
  const money = useMoney();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
        <dd className={cn("text-[13px] font-semibold", tone)}>
          <Masked className="tabular">{money.compact(value)}</Masked>
        </dd>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${most > 0 ? (value / most) * 100 : 0}%`, background: color }} />
      </div>
    </div>
  );
}

/** The loan as a road: behind you, still ahead at this pace, and where the plan ends. */
function PayoffTrack({
  start,
  today,
  payoff,
  planned,
  className,
}: {
  start: Date;
  today: Date;
  payoff: Date;
  planned: Date | null;
  className?: string;
}) {
  const from = Math.min(start.getTime(), today.getTime());
  const to = Math.max(payoff.getTime(), planned?.getTime() ?? 0);
  const at = (d: Date) => Math.min(100, Math.max(0, ((d.getTime() - from) / (to - from || 1)) * 100));
  const now = at(today);
  const clear = at(payoff);
  const plan = planned && planned > today ? at(planned) : null;
  const early = plan !== null && clear < plan;
  const gapColor = early ? "hsl(var(--positive-fill))" : "hsl(var(--caution-fill))";
  // Labels near either end lean inwards instead of leaving the card.
  const place = (pct: number) => ({
    left: `${pct}%`,
    transform: `translateX(${pct < 14 ? 0 : pct > 86 ? -100 : -50}%)`,
  });
  const month = (d: Date) => format(d, "MMM yyyy");

  return (
    <div
      className={className}
      role="img"
      aria-label={`Loan from ${month(start)}, clear around ${month(payoff)}${planned ? `, planned for ${month(planned)}` : ""}`}
    >
      <div className="relative h-4 text-[11px] font-medium" aria-hidden>
        {clear - now > 22 ? (
          <span className="absolute whitespace-nowrap text-muted-foreground" style={place(now)}>
            Today
          </span>
        ) : null}
        <span className="absolute whitespace-nowrap" style={place(clear)}>
          Debt-free
        </span>
      </div>
      <div className="relative mt-1.5 h-3" aria-hidden>
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-muted" />
        <span
          className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full"
          style={{ width: `${now}%`, background: "hsl(var(--viz-6))" }}
        />
        <span
          className="absolute top-1/2 h-1.5 -translate-y-1/2"
          style={{ left: `${now}%`, width: `${clear - now}%`, background: "hsl(var(--viz-6) / 0.3)" }}
        />
        {plan !== null && Math.abs(plan - clear) > 0.5 ? (
          <span
            className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full"
            style={{
              left: `${Math.min(plan, clear)}%`,
              width: `${Math.abs(plan - clear)}%`,
              background: `repeating-linear-gradient(135deg, ${gapColor} 0 2px, transparent 2px 6px)`,
            }}
          />
        ) : null}
        <span
          className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground"
          style={{ left: `${now}%` }}
        />
        <span
          className="absolute top-1/2 h-3 w-3 -translate-y-1/2 rounded-full border-2 border-card bg-positive-fill"
          style={{ left: `${clear}%`, transform: `translate(${clear > 98 ? -100 : -50}%, -50%)` }}
        />
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-muted-foreground" aria-hidden>
        <span className="absolute left-0">{month(start)}</span>
        {plan !== null && plan > 40 ? (
          <span className="absolute whitespace-nowrap" style={place(plan)}>
            Plan: {month(planned!)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Fact({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border p-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-0.5 truncate text-sm font-semibold", tone)}>{value}</dd>
    </div>
  );
}
