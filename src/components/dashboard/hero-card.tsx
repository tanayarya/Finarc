"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDownLeft, ArrowDownRight, ArrowLeftRight, ArrowUpRight, CreditCard, PieChart } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { useAppSettings } from "@/hooks/use-settings";
import { TransactionDialog } from "@/components/transactions/transaction-dialog";
import { Amount, PrivacyToggle, toNumber } from "@/components/kit/money";
import { WidgetCard } from "@/components/kit/widget";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

type QuickType = "EXPENSE" | "INCOME" | "TRANSFER" | "CREDIT_PAYMENT";

const QUICK_ACTIONS: Array<{
  type: QuickType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: "EXPENSE", label: "Add expense", icon: ArrowUpRight },
  { type: "INCOME", label: "Add income", icon: ArrowDownLeft },
  { type: "TRANSFER", label: "Transfer", icon: ArrowLeftRight },
  { type: "CREDIT_PAYMENT", label: "Pay card", icon: CreditCard },
];

const ACTION_BASE =
  "group flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-0.5 py-1 text-center text-[11px] font-medium leading-tight transition-[background-color,transform,box-shadow] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card @[30rem]:h-10 @[30rem]:shrink-0 @[30rem]:flex-row @[30rem]:gap-2 @[30rem]:rounded-full @[30rem]:py-0 @[30rem]:pl-1.5 @[30rem]:pr-4 @[30rem]:text-sm";
const ACTION_SECONDARY =
  "text-foreground @[30rem]:bg-card @[30rem]:shadow-card @[30rem]:ring-1 @[30rem]:ring-border @[30rem]:hover:bg-accent";
const ACTION_ICON =
  "grid h-12 w-12 place-items-center rounded-2xl transition-transform duration-200 group-hover:rotate-[-8deg] group-hover:scale-105 @[30rem]:h-7 @[30rem]:w-7 @[30rem]:rounded-full";

export function HeroCard({
  summary,
  rangeLabel,
  index = 0,
  className,
}: {
  summary: DashboardData["summary"];
  rangeLabel: string;
  index?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const { defaultAccountId } = useAppSettings();
  const [dialog, setDialog] = React.useState<{
    open: boolean;
    type: QuickType;
  }>({ open: false, type: "EXPENSE" });

  const assets = toNumber(summary.totalAssets);
  const liabilities = Math.abs(toNumber(summary.totalLiabilities));
  const net = toNumber(summary.net);
  const positive = net >= 0;
  const both = assets + liabilities;
  const assetShare = both > 0 ? assets / both : 1;
  const debtRatio = assets > 0 ? liabilities / assets : 0;
  const delay = 0.15 + index * 0.06;

  return (
    <WidgetCard index={index} label="Net worth" className={cn("overflow-hidden p-6 md:p-7", className)}>
      <div className="relative flex items-center gap-1">
        <span className="text-sm font-medium text-muted-foreground">Net worth</span>
        <PrivacyToggle />
        <span className="ml-auto truncate rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          {rangeLabel}
        </span>
      </div>

      <Amount
        value={summary.netWorth}
        delay={delay}
        className="relative mt-1 text-[clamp(2.25rem,8cqw,3.75rem)] font-semibold leading-[1.08] tracking-[-0.035em]"
      />

      <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full py-1 pl-1.5 pr-2.5 text-xs font-semibold",
            positive ? "bg-positive-fill/15 text-positive" : "bg-negative-fill/15 text-negative",
          )}
        >
          {positive ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
          <Amount value={Math.abs(net)} notation="standard" delay={delay} />
          <span>{positive ? "saved" : "overspent"}</span>
        </span>
        <span className="text-muted-foreground">
          <span className="font-medium text-foreground">{formatPercent(summary.savingsRate)}</span> savings rate this
          period
        </span>
      </div>

      {/* Assets against liabilities. */}
      <div className="relative mt-7">
        <div className="flex items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-positive-fill" aria-hidden />
              Assets
            </p>
            <Amount value={assets} delay={delay} className="mt-1 text-base font-semibold md:text-lg" />
          </div>
          <div className="min-w-0 text-right">
            <p className="flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
              Liabilities
              <span className="h-2 w-2 rounded-full bg-negative-fill" aria-hidden />
            </p>
            <Amount value={liabilities} delay={delay} className="mt-1 text-base font-semibold md:text-lg" />
          </div>
        </div>
        <div
          className="mt-3 flex h-2.5 gap-1"
          role="img"
          aria-label={`Liabilities are ${formatPercent(debtRatio)} of assets`}
        >
          <motion.div
            className="h-full min-w-[6px] rounded-full bg-positive-fill"
            style={{ flexBasis: 0 }}
            initial={reduce ? false : { flexGrow: 0.5 }}
            animate={{ flexGrow: assetShare }}
            transition={{ type: "spring", stiffness: 90, damping: 18, delay }}
          />
          {liabilities > 0 ? (
            <motion.div
              className="h-full min-w-[6px] rounded-full bg-negative-fill"
              style={{ flexBasis: 0 }}
              initial={reduce ? false : { flexGrow: 0.5 }}
              animate={{ flexGrow: 1 - assetShare }}
              transition={{ type: "spring", stiffness: 90, damping: 18, delay }}
            />
          ) : null}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Liabilities are <span className="font-medium text-foreground">{formatPercent(debtRatio)}</span> of what you
          own
        </p>
      </div>

      {/* Quick actions open the existing transaction form with the type preset.
          Narrow cards get an app-style icon grid; wider cards get pills. */}
      <div className="mt-6 grid grid-cols-5 gap-1 @[30rem]:flex @[30rem]:flex-wrap @[30rem]:gap-2">
        {QUICK_ACTIONS.map((action, i) => {
          const Icon = action.icon;
          const primary = i === 0;
          return (
            <button
              key={action.type}
              type="button"
              onClick={() => setDialog({ open: true, type: action.type })}
              className={cn(
                ACTION_BASE,
                primary
                  ? "@[30rem]:bg-primary @[30rem]:text-primary-foreground @[30rem]:hover:bg-primary/90"
                  : ACTION_SECONDARY,
              )}
            >
              <span
                className={cn(
                  ACTION_ICON,
                  primary
                    ? "bg-primary text-primary-foreground shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.7)] @[30rem]:bg-white/20 @[30rem]:shadow-none"
                    : "bg-card shadow-card ring-1 ring-border @[30rem]:bg-muted @[30rem]:shadow-none @[30rem]:ring-0",
                )}
              >
                <Icon className="h-[18px] w-[18px] @[30rem]:h-3.5 @[30rem]:w-3.5" />
              </span>
              {action.label}
            </button>
          );
        })}
        <Link href="/budgets" className={cn(ACTION_BASE, ACTION_SECONDARY)}>
          <span
            className={cn(
              ACTION_ICON,
              "bg-card shadow-card ring-1 ring-border @[30rem]:bg-muted @[30rem]:shadow-none @[30rem]:ring-0",
            )}
          >
            <PieChart className="h-[18px] w-[18px] @[30rem]:h-3.5 @[30rem]:w-3.5" />
          </span>
          Budgets
        </Link>
      </div>

      <TransactionDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        defaultType={dialog.type}
        defaultAccountId={defaultAccountId}
      />
    </WidgetCard>
  );
}
