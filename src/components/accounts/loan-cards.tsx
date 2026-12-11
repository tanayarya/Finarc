"use client";

import * as React from "react";
import useSWR from "swr";
import { addMonths, differenceInCalendarMonths, format, startOfMonth, subDays, subMonths } from "date-fns";
import { CalendarClock, ChartNoAxesColumn } from "lucide-react";
import type { TransactionRow } from "@/hooks/use-data";
import { Amount, Masked, useMoney } from "@/components/kit/money";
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
  loanEndDate?: string | null;
}

function useLoanPayments(accountId: string) {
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
          "Hover a month to read it"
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
          <div className="mt-5">
            <p className="text-xs text-muted-foreground">{payoff ? "Debt-free around" : "Debt-free date"}</p>
            <p className="mt-0.5 text-[28px] font-semibold leading-tight tracking-[-0.03em]">
              {payoff ? format(payoff, "MMM yyyy") : "Not enough payments yet"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {payoff ? (
                <>
                  {monthsLeft} month{monthsLeft === 1 ? "" : "s"} at about{" "}
                  <Masked className="tabular font-medium text-foreground">{money.format(pace)}</Masked> a month
                </>
              ) : (
                "Record a few monthly payments to see when this loan clears."
              )}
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
          <div className="mt-5">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Left to pay</span>
              <Amount value={balance} className="text-[11px] font-semibold text-foreground" rollIn={false} />
            </div>
          </div>
          <dl className="mt-auto grid grid-cols-2 gap-3 pt-5">
            <Fact label="Recent pace" value={pace > 0 ? <Masked>{money.compact(pace)} / mo</Masked> : "—"} />
            <Fact label="Planned end" value={planned ? format(planned, "MMM yyyy") : "Not set"} />
            <Fact
              label="Needed for plan"
              value={needed ? <Masked>{money.compact(needed)} / mo</Masked> : "—"}
              tone={needed && pace > 0 && needed > pace * 1.005 ? "text-caution" : undefined}
            />
            <Fact label="Payments counted" value={String(recent.length)} />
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

function Fact({ label, value, tone }: { label: string; value: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-border p-3">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={cn("tabular mt-0.5 truncate text-sm font-semibold", tone)}>{value}</dd>
    </div>
  );
}
