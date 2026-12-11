"use client";

import * as React from "react";
import { format } from "date-fns";
import { motion } from "motion/react";
import { ArrowLeftRight } from "lucide-react";
import type { TransactionRow } from "@/hooks/use-data";
import { describeTransaction } from "@/components/transactions/transaction-row";
import { Masked } from "@/components/kit/money";
import { EmptyNote, IconChip, WidgetCard, WidgetHeader, WidgetLink, type Tint } from "@/components/kit/widget";
import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import { isFresh } from "@/lib/fresh-items";

const TYPE_TINT: Record<TransactionRow["type"], Tint> = {
  INCOME: "positive",
  EXPENSE: "negative",
  TRANSFER: "brand",
  CREDIT_PAYMENT: "violet",
  LOAN_PAYMENT: "sky",
};

export function ActivityCard({
  transactions,
  index = 0,
  className,
}: {
  transactions: TransactionRow[];
  index?: number;
  className?: string;
}) {
  return (
    <WidgetCard index={index} label="Recent transactions" className={cn("px-0 pb-3 md:px-0", className)}>
      <div className="px-5 md:px-6">
        <WidgetHeader
          icon={<ArrowLeftRight />}
          tint="brand"
          title="Recent transactions"
          subtitle="Latest activity across all accounts"
          action={<WidgetLink href="/transactions" />}
        />
      </div>

      {transactions.length === 0 ? (
        <div className="px-5 pb-2 md:px-6">
          <EmptyNote className="mt-5" title="Nothing yet" description="Record your first transaction to start tracking." />
        </div>
      ) : (
        <div className="mt-4">
          {/* Column heads, wide cards only. */}
          <div className="mx-3 hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_108px_minmax(0,1fr)] gap-4 rounded-xl bg-muted px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground @[640px]:grid md:mx-4">
            <span>Name</span>
            <span>Category</span>
            <span>Date</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="mt-1 px-3 md:px-4">
            {transactions.map((tx, i) => (
              <motion.li
                key={tx.id}
                className={isFresh(tx.id) ? "fresh-flash rounded-xl" : undefined}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.04, type: "spring", stiffness: 300, damping: 28 }}
              >
                <ActivityRow tx={tx} />
              </motion.li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  );
}

function ActivityRow({ tx }: { tx: TransactionRow }) {
  const { Icon, isInvestmentFlow, sign, currency, subtitle, label } = describeTransaction(tx);
  const date = new Date(tx.occurredAt);
  const tint: Tint = isInvestmentFlow ? "teal" : TYPE_TINT[tx.type];
  const amountTone = isInvestmentFlow
    ? "text-foreground"
    : tx.type === "INCOME"
      ? "text-positive"
      : tx.type === "EXPENSE"
        ? "text-negative"
        : "text-foreground";
  const showTypeBadge = isInvestmentFlow || (tx.type !== "INCOME" && tx.type !== "EXPENSE");
  const category = tx.category?.name ?? (showTypeBadge ? label : null);

  return (
    <div className="group flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors hover:bg-muted @[640px]:grid @[640px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_108px_minmax(0,1fr)] @[640px]:gap-4 @[640px]:px-3">
      {/* Name */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconChip icon={<Icon />} tint={tint} className="transition-transform duration-200 group-hover:scale-105" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{tx.description || label}</p>
          <p className="truncate text-xs text-muted-foreground">
            <span className="@[640px]:hidden">{format(date, "MMM d")} · </span>
            {subtitle}
          </p>
        </div>
      </div>

      {/* Category (wide) */}
      <div className="hidden min-w-0 @[640px]:block">
        {category ? (
          <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: tx.category?.color ?? "hsl(var(--muted-foreground))" }}
              aria-hidden
            />
            <span className="truncate">{category}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Date (wide) */}
      <span className="hidden whitespace-nowrap text-sm text-muted-foreground @[640px]:block">{format(date, "MMM d, yyyy")}</span>

      {/* Amount */}
      <div className="flex shrink-0 flex-col items-end gap-0.5 @[640px]:min-w-0">
        <Masked className={cn("tabular max-w-full truncate text-sm font-semibold", amountTone)}>
          {sign}
          {formatCurrency(tx.amount, currency)}
        </Masked>
        {showTypeBadge ? (
          <span className="rounded-full bg-muted px-2 py-px text-[10px] font-medium text-muted-foreground @[640px]:hidden">{label}</span>
        ) : null}
      </div>
    </div>
  );
}
