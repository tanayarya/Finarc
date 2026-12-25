"use client";

import * as React from "react";
import { addMonths, differenceInCalendarMonths, format } from "date-fns";
import { Minus, PartyPopper, Plus } from "lucide-react";
import { extraStep, inferLoanRate, planLoan } from "@/lib/finance/loan-plan";
import { Masked, useMoney, usePrivacy } from "@/components/kit/money";
import { Slider } from "@/components/kit/slider";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { MonthTiles, type MonthTile } from "@/components/charts/month-tiles";
import { cn } from "@/lib/utils";
import { useLoanPayments } from "./loan-cards";

interface PlanAccount {
  id: string;
  openingBalance: string;
  loanPrincipal?: string | null;
  loanStartDate?: string | null;
  loanEndDate?: string | null;
}

const PRINCIPAL = "hsl(var(--viz-6))";
const INTEREST = "hsl(var(--caution-fill))";

/** "3 years 2 months" */
function span(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years ? `${years} year${years === 1 ? "" : "s"}` : "", rest ? `${rest} month${rest === 1 ? "" : "s"}` : ""]
    .filter(Boolean)
    .join(" ");
}

/**
 * Every payment left on the loan as a tile, and what paying a little extra does
 * to them. A try-out only: nothing here is saved to the loan.
 */
export function LoanPlanCard({
  account,
  balance,
  index = 0,
  className,
}: {
  account: PlanAccount;
  balance: number;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const { payments, months } = useLoanPayments(account.id);
  const [now] = React.useState(() => new Date());
  const [extra, setExtra] = React.useState(0);
  const [active, setActive] = React.useState<number | null>(null);

  // The usual instalment: the middle one of the months that had a payment.
  const payment = React.useMemo(() => {
    const paid = months.filter((m) => m.total > 0).map((m) => m.total).sort((a, b) => a - b);
    return paid.length ? paid[Math.floor(paid.length / 2)] : 0;
  }, [months]);

  // The loan doesn't store its rate, so start from the one its own terms imply.
  const inferred = React.useMemo(() => {
    const principal = Number(account.loanPrincipal) || 0;
    if (!account.loanStartDate || !account.loanEndDate || !principal) return null;
    const term = differenceInCalendarMonths(new Date(account.loanEndDate), new Date(account.loanStartDate));
    return inferLoanRate(principal, term, payment);
  }, [account.loanPrincipal, account.loanStartDate, account.loanEndDate, payment]);

  const storageKey = `finarc:loan-rate:${account.id}`;
  const [typed, setTyped] = React.useState<number | null>(null);
  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      if (stored !== null && Number.isFinite(Number(stored))) setTyped(Number(stored));
    } catch {
      // Private windows may refuse storage; the implied rate is used instead.
    }
  }, [storageKey]);
  const rate = typed ?? inferred ?? 0;
  const setRate = (next: number) => {
    const value = Math.round(Math.min(40, Math.max(0, next)) * 100) / 100;
    setTyped(value);
    try {
      window.localStorage.setItem(storageKey, String(value));
    } catch {
      // Not kept for next time; the card still works.
    }
  };

  const base = React.useMemo(() => planLoan(balance, payment, rate), [balance, payment, rate]);
  const faster = React.useMemo(() => planLoan(balance, payment + extra, rate), [balance, payment, extra, rate]);

  const tiles = React.useMemo<MonthTile[]>(() => {
    if (!base || !faster) return [];
    return base.payments.map((p, i) => {
      const when = addMonths(now, i + 1);
      const live = faster.payments[i];
      const shown = live ?? p;
      return {
        key: String(i),
        interest: shown.interest / (shown.interest + shown.principal || 1),
        dropped: !live,
        rowLabel: format(when, "MMM yy"),
        description: live
          ? `${format(when, "MMMM yyyy")}: ${
              hidden ? "amounts hidden" : `${money.format(live.principal)} off the loan, ${money.format(live.interest)} interest`
            }`
          : `${format(when, "MMMM yyyy")}: no payment needed`,
      };
    });
  }, [base, faster, now, hidden, money]);

  // Nothing to plan for a cleared loan, or before the first payment is recorded.
  if (balance <= 0 || payments.length === 0 || payment <= 0) return null;

  const step = extraStep(payment);
  const sooner = base && faster ? base.payments.length - faster.payments.length : 0;
  const lessInterest = base && faster ? base.totalInterest - faster.totalInterest : 0;
  const end = faster ? addMonths(now, faster.payments.length) : null;
  const focus = active !== null && faster ? { when: addMonths(now, active + 1), live: faster.payments[active] } : null;

  return (
    <WidgetCard index={index} label="Pay it off sooner" className={className}>
      <WidgetHeader
        icon={<PartyPopper />}
        tint="positive"
        title="Pay it off sooner"
        subtitle="What a little extra each month does"
      />
      <div className="mt-5 grid gap-x-8 gap-y-6 @3xl:grid-cols-[260px_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Debt-free in</p>
          <p className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]">
            {end ? format(end, "MMM yyyy") : "Never at this pace"}
          </p>
          <p className="mt-1 min-h-10 text-xs leading-relaxed text-muted-foreground">
            {!faster ? (
              "This payment doesn't cover the interest. Check the rate below."
            ) : sooner > 0 ? (
              <>
                <span className="font-semibold text-positive">{span(sooner)} sooner</span>
                {lessInterest >= 1 ? (
                  <>
                    , with <Masked className="tabular font-semibold text-positive">{money.compact(lessInterest)}</Masked> less
                    interest
                  </>
                ) : null}
              </>
            ) : (
              <>
                {faster.payments.length} payments of{" "}
                <Masked className="tabular font-medium text-foreground">{money.compact(payment)}</Masked>
                {faster.totalInterest >= 1 ? (
                  <>
                    , <Masked className="tabular font-medium text-foreground">{money.compact(faster.totalInterest)}</Masked> of it
                    interest
                  </>
                ) : null}
              </>
            )}
          </p>

          <div className="mt-5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-muted-foreground">Extra each month</span>
              <Masked className="tabular text-sm font-semibold">{`+${money.compact(extra)}`}</Masked>
            </div>
            <Slider
              className="mt-1"
              value={extra}
              max={step * 40}
              step={step}
              onChange={setExtra}
              label="Extra each month"
              valueText={hidden ? "Amount hidden" : money.format(extra)}
              color="hsl(var(--positive-fill))"
            />
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Interest rate</p>
              <p className="text-[11px] text-muted-foreground">
                {typed !== null ? "Set by you" : inferred !== null ? "Worked out from your loan" : "Set your lender's rate"}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-border p-1">
              <RateButton label="Lower the rate" onClick={() => setRate(rate - 0.1)} disabled={rate <= 0}>
                <Minus />
              </RateButton>
              <span className="tabular w-14 text-center text-[13px] font-semibold" aria-live="polite">
                {rate.toFixed(2)}%
              </span>
              <RateButton label="Raise the rate" onClick={() => setRate(rate + 0.1)}>
                <Plus />
              </RateButton>
            </div>
          </div>
        </div>

        <div className="min-w-0">
          {tiles.length > 0 ? (
            <>
              <div className="mb-3 flex min-h-[20px] flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                {focus ? (
                  <span className="text-xs">
                    <span className="font-medium text-foreground">{format(focus.when, "MMM yyyy")}</span> ·{" "}
                    {focus.live ? (
                      <>
                        <Masked className="tabular font-medium text-foreground">{money.compact(focus.live.principal)}</Masked> off
                        the loan, <Masked className="tabular">{money.compact(focus.live.interest)}</Masked> interest
                      </>
                    ) : (
                      <span className="font-medium text-positive">no payment needed</span>
                    )}
                  </span>
                ) : (
                  <>
                    <Key color={PRINCIPAL} label="Off the loan" />
                    {rate > 0 ? <Key color={INTEREST} label="Interest" /> : null}
                    <Key label="Not needed" />
                    <span>One tile is one month</span>
                  </>
                )}
              </div>
              <MonthTiles
                tiles={tiles}
                principalColor={PRINCIPAL}
                interestColor={INTEREST}
                activeIndex={active}
                onActiveChange={setActive}
                label="Loan payments left, month by month"
              />
            </>
          ) : null}
        </div>
      </div>
      <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
        A try-out: nothing changes on your loan. It uses the balance in Finarc and one steady rate, so your lender&apos;s
        figures may differ.
      </p>
    </WidgetCard>
  );
}

function RateButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-7 w-7 place-items-center rounded-full bg-muted text-muted-foreground transition-[color,transform] hover:text-foreground active:scale-90 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:h-3.5 [&_svg]:w-3.5"
    >
      {children}
    </button>
  );
}

function Key({ color, label }: { color?: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={cn("h-2.5 w-2.5 rounded-[3px]", !color && "shadow-[inset_0_0_0_1px_hsl(var(--muted-foreground)/0.35)]")}
        style={color ? { background: color } : undefined}
        aria-hidden
      />
      {label}
    </span>
  );
}
