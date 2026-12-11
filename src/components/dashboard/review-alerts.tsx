"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Landmark, PiggyBank, X } from "lucide-react";
import { toast } from "sonner";
import type { DashboardData } from "@/hooks/use-data";
import { useCurrency } from "@/components/currency-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusButton, type ButtonStatus } from "@/components/ui/status-button";
import { IconChip, type Tint } from "@/components/kit/widget";
import { postJson } from "@/lib/fetcher";
import { cn } from "@/lib/utils";

/** How long the check stays on an approved review before the list refreshes. */
const SUCCESS_BEAT = 700;

export function ReviewAlerts({ data, onDone }: { data: DashboardData; onDone: () => void }) {
  const reduce = useReducedMotion();
  const cards: Array<{ key: string; node: React.ReactNode }> = [];

  if (data.maturedHoldings.length > 0) {
    cards.push({
      key: `maturity-${data.maturedHoldings[0].dismissMarker}`,
      node: <MaturityReviewCard holdings={data.maturedHoldings} onDone={onDone} />,
    });
  }
  if (data.savingsInterestReviews.length > 0) {
    cards.push({
      key: `savings-${data.savingsInterestReviews[0].dismissMarker}`,
      node: <SavingsInterestReviewCard reviews={data.savingsInterestReviews} onDone={onDone} />,
    });
  }
  if (data.bondInterestReviews.length > 0) {
    cards.push({
      key: `bond-${data.bondInterestReviews[0].dismissMarker}`,
      node: <BondInterestReviewCard reviews={data.bondInterestReviews} onDone={onDone} />,
    });
  }

  return (
    <div id="reviews" className="scroll-mt-6">
      <AnimatePresence initial={false}>
        {cards.map((card) => (
          <motion.div
            key={card.key}
            layout={!reduce}
            initial={reduce ? false : { opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={
              reduce
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    height: 0,
                    scale: 0.98,
                    transition: { duration: 0.32, ease: [0.4, 0, 0.2, 1] },
                  }
            }
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            className="overflow-hidden"
          >
            <div className="pb-3">{card.node}</div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/* ── Shared layout ──────────────────────────────────────────────────────── */

function AlertShell({
  tint,
  icon,
  title,
  detail,
  children,
}: {
  tint: Tint;
  icon: React.ReactNode;
  title: React.ReactNode;
  detail: React.ReactNode;
  children: React.ReactNode;
}) {
  const accent: Record<string, string> = {
    caution: "before:bg-caution-fill",
    positive: "before:bg-positive-fill",
    sky: "before:bg-viz-6",
  };
  return (
    <div
      className={cn(
        "surface relative flex flex-col gap-3 overflow-hidden py-4 pl-5 pr-4 lg:flex-row lg:items-center lg:justify-between",
        "before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-r-full",
        accent[tint],
      )}
    >
      <div className="flex min-w-0 gap-3">
        <IconChip icon={icon} tint={tint} />
        <div className="min-w-0">
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">{detail}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

function DismissButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-9 w-9 shrink-0 text-muted-foreground hover:rotate-90"
      onClick={onClick}
      aria-label={label}
    >
      <X className="h-4 w-4 transition-transform" />
    </Button>
  );
}

function useSuccessBeat(onDone: () => void) {
  const [status, setStatus] = React.useState<ButtonStatus>("idle");
  const timer = React.useRef<number | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  const succeed = React.useCallback(() => {
    setStatus("success");
    timer.current = window.setTimeout(() => {
      setStatus("idle");
      onDone();
    }, SUCCESS_BEAT);
  }, [onDone]);
  return { status, setStatus, succeed };
}

/* ── Bond interest ─────────────────────────────────────────────────────── */

function BondInterestReviewCard({
  reviews,
  onDone,
}: {
  reviews: DashboardData["bondInterestReviews"];
  onDone: () => void;
}) {
  const { formatCurrency } = useCurrency();
  const primary = reviews[0];
  const [netAmount, setNetAmount] = React.useState(primary.netAmount);
  const { status, setStatus, succeed } = useSuccessBeat(onDone);
  const extraCount = reviews.length - 1;

  React.useEffect(() => {
    setNetAmount(primary.netAmount);
  }, [primary.netAmount, primary.holdingId, primary.periodStart]);

  const approve = async () => {
    try {
      setStatus("pending");
      await postJson("/api/bond-interest/approve", {
        holdingId: primary.holdingId,
        periodStart: primary.periodStart,
        periodEnd: primary.periodEnd,
        grossInterest: primary.grossInterest,
        tdsAmount: primary.tdsAmount,
        netAmount,
      });
      toast.success("Bond interest recorded");
      succeed();
    } catch (e) {
      setStatus("idle");
      toast.error(e instanceof Error ? e.message : "Failed to record bond interest");
    }
  };
  const dismiss = async () => {
    try {
      await postJson("/api/dashboard/reviews/dismiss", {
        marker: primary.dismissMarker,
      });
      toast.success("Hidden for this month");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to hide review");
    }
  };

  return (
    <AlertShell
      tint="sky"
      icon={<Landmark />}
      title={
        <>
          Review bond interest for {primary.name}
          {extraCount > 0 ? `, plus ${extraCount} more` : ""}
        </>
      }
      detail={
        <>
          Gross {formatCurrency(primary.grossInterest)} · TDS {formatCurrency(primary.tdsAmount)} ·{" "}
          {format(new Date(primary.periodStart), "MMM d")} - {format(new Date(primary.periodEnd), "MMM d, yyyy")}
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:grid-cols-[9rem_auto_auto]">
        <Input
          className="h-9 tabular"
          inputMode="decimal"
          value={netAmount}
          onChange={(e) => setNetAmount(e.target.value)}
          aria-label="Bond interest net credited amount"
        />
        <StatusButton size="sm" className="h-9" status={status} onClick={approve} successLabel="Recorded">
          Approve
          <span className="max-sm:sr-only"> {formatCurrency(netAmount)}</span>
        </StatusButton>
        <DismissButton label="Hide bond interest review" onClick={dismiss} />
      </div>
    </AlertShell>
  );
}

/* ── Savings interest ──────────────────────────────────────────────────── */

function SavingsInterestReviewCard({
  reviews,
  onDone,
}: {
  reviews: DashboardData["savingsInterestReviews"];
  onDone: () => void;
}) {
  const { formatCurrency } = useCurrency();
  const primary = reviews[0];
  const [amount, setAmount] = React.useState(primary.amount);
  const { status, setStatus, succeed } = useSuccessBeat(onDone);
  const extraCount = reviews.length - 1;

  React.useEffect(() => {
    setAmount(primary.amount);
  }, [primary.amount, primary.accountId, primary.periodStart]);

  const normalizedAmount = amount.startsWith(".") ? `0${amount}` : amount;
  const isValidAmount = /^\d+(\.\d{1,2})?$/.test(normalizedAmount) && Number(normalizedAmount) > 0;

  const approve = async () => {
    try {
      setStatus("pending");
      await postJson("/api/savings-interest/approve", {
        accountId: primary.accountId,
        periodStart: primary.periodStart,
        periodEnd: primary.periodEnd,
        amount: normalizedAmount,
      });
      toast.success("Savings interest recorded");
      succeed();
    } catch (e) {
      setStatus("idle");
      toast.error(e instanceof Error ? e.message : "Failed to record interest");
    }
  };
  const dismiss = async () => {
    try {
      await postJson("/api/dashboard/reviews/dismiss", {
        marker: primary.dismissMarker,
      });
      toast.success("Hidden for this month");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to hide review");
    }
  };

  return (
    <AlertShell
      tint="positive"
      icon={<PiggyBank />}
      title={
        <>
          Review savings interest for {primary.accountName}
          {extraCount > 0 ? `, plus ${extraCount} more` : ""}
        </>
      }
      detail={
        <>
          {format(new Date(primary.periodStart), "MMM d, yyyy")} - {format(new Date(primary.periodEnd), "MMM d, yyyy")}{" "}
          at {primary.rate}% p.a. daily balance basis.
        </>
      }
    >
      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 sm:grid-cols-[9rem_auto_auto]">
        <Input
          className="h-9 tabular"
          inputMode="decimal"
          value={amount}
          onChange={(e) => {
            const next = e.target.value;
            if (/^\d*(\.\d{0,2})?$/.test(next)) setAmount(next);
          }}
          aria-label="Savings interest amount"
        />
        <StatusButton
          size="sm"
          className="h-9"
          status={status}
          disabled={!isValidAmount}
          onClick={approve}
          successLabel="Recorded"
        >
          Approve
          {isValidAmount ? <span className="max-sm:sr-only"> {formatCurrency(normalizedAmount)}</span> : null}
        </StatusButton>
        <DismissButton label="Hide savings interest review" onClick={dismiss} />
      </div>
    </AlertShell>
  );
}

/* ── Matured holdings ──────────────────────────────────────────────────── */

function MaturityReviewCard({ holdings, onDone }: { holdings: DashboardData["maturedHoldings"]; onDone: () => void }) {
  const { formatCurrency } = useCurrency();
  const primary = holdings[0];
  const extraCount = holdings.length - 1;
  const dismiss = async () => {
    try {
      await postJson("/api/dashboard/reviews/dismiss", {
        marker: primary.dismissMarker,
      });
      toast.success("Hidden for this month");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to hide review");
    }
  };

  return (
    <AlertShell
      tint="caution"
      icon={<AlertTriangle />}
      title={
        <>
          {primary.name} has matured
          {extraCount > 0 ? `, plus ${extraCount} more` : ""}
        </>
      }
      detail={
        <>
          Review redemption for {formatCurrency(primary.principal)} in {primary.accountName}
          {primary.maturityDate ? ` · matured ${format(new Date(primary.maturityDate), "MMM d, yyyy")}` : ""}.
        </>
      }
    >
      <div className="flex gap-2 sm:self-center">
        <Button asChild size="sm" variant="outline" className="h-9">
          <Link href="/investments">Review</Link>
        </Button>
        <DismissButton label="Hide maturity review" onClick={dismiss} />
      </div>
    </AlertShell>
  );
}
