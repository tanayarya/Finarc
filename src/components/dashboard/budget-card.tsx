"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Wallet } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Masked, Num, useMoney } from "@/components/kit/money";
import { EmptyNote, MoreLink, WidgetCard, WidgetHeader, WidgetLink } from "@/components/kit/widget";
import { Meter } from "@/components/charts/meter";
import { StackBar } from "@/components/charts/stack-bar";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

type Budget = DashboardData["budgets"][number];

const STATUS = {
  OVER_BUDGET: { label: "Over", color: "hsl(var(--negative-fill))", text: "text-negative" },
  NEAR_LIMIT: { label: "Near limit", color: "hsl(var(--caution-fill))", text: "text-caution" },
  HEALTHY: { label: "On track", color: "hsl(var(--positive-fill))", text: "text-positive" },
} as const;

export function BudgetCard({ data, index = 0, className }: { data: Budget[]; index?: number; className?: string }) {
  const money = useMoney();
  const over = data.filter((b) => b.status === "OVER_BUDGET").length;
  const near = data.filter((b) => b.status === "NEAR_LIMIT").length;
  const healthy = data.length - over - near;

  // Most urgent first, then the biggest spend.
  const visible = [...data]
    .sort((a, b) => {
      const priority = { OVER_BUDGET: 0, NEAR_LIMIT: 1, HEALTHY: 2 } as const;
      const priorityDiff = priority[a.status] - priority[b.status];
      if (priorityDiff !== 0) return priorityDiff;
      const spentDiff = Number(b.spent) - Number(a.spent);
      if (spentDiff !== 0) return spentDiff;
      return b.usage - a.usage;
    })
    .slice(0, 5);

  return (
    <WidgetCard index={index} label="Budget health" className={className}>
      <WidgetHeader icon={<Wallet />} tint="amber" title="Budget health" subtitle="This period's limits" action={<WidgetLink href="/budgets" />} />

      {data.length === 0 ? (
        <EmptyNote
          className="mt-5"
          title="No budgets defined yet"
          description="Set a monthly limit for a category to track it here."
          action={
            <Link href="/budgets" className="text-xs font-medium text-brand hover:underline">
              Create a budget
            </Link>
          }
        />
      ) : (
        <>
          <div className="mt-5 flex items-end justify-between gap-3">
            <div>
              <p className="text-[28px] font-semibold leading-none tracking-[-0.03em]">
                <Num value={healthy} delay={0.25} />
                <span className="text-base font-medium text-muted-foreground">/{data.length}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">budgets on track</p>
            </div>
            <div className="flex flex-wrap justify-end gap-1.5 text-[11px] font-semibold">
              {over > 0 ? <span className="rounded-full bg-negative-fill/15 px-2 py-0.5 text-negative">{over} over</span> : null}
              {near > 0 ? <span className="rounded-full bg-caution-fill/15 px-2 py-0.5 text-caution">{near} near</span> : null}
              {over === 0 && near === 0 ? (
                <span className="rounded-full bg-positive-fill/15 px-2 py-0.5 text-positive">All on track</span>
              ) : null}
            </div>
          </div>
          <StackBar
            className="mt-3"
            height={8}
            delay={0.3}
            label={`${healthy} on track, ${near} near limit, ${over} over budget`}
            items={[
              { key: "healthy", label: "On track", value: healthy, color: STATUS.HEALTHY.color },
              { key: "near", label: "Near limit", value: near, color: STATUS.NEAR_LIMIT.color },
              { key: "over", label: "Over", value: over, color: STATUS.OVER_BUDGET.color },
            ]}
          />

          <ul className="mt-5 space-y-3.5">
            {visible.map((b, i) => {
              const status = STATUS[b.status];
              const spent = Number(b.spent);
              const allocated = Number(b.allocated);
              return (
                <motion.li
                  key={b.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 + i * 0.05 }}
                >
                  <div className="flex items-center gap-2 text-sm">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: b.category?.color ?? status.color }}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{b.category?.name ?? b.name}</span>
                    <span className={cn("tabular shrink-0 text-xs font-semibold", status.text)}>
                      {formatPercent(b.usage, 0)}
                    </span>
                  </div>
                  <Meter
                    className="mt-1.5"
                    value={Math.min(1, b.usage)}
                    color={status.color}
                    delay={0.35 + i * 0.05}
                    label={`${b.category?.name ?? b.name} budget used`}
                  />
                  <p className="tabular mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
                    <Masked className="truncate">
                      {money.format(spent)} of {money.format(allocated)}
                    </Masked>
                    {spent > allocated ? (
                      <Masked className="shrink-0 font-medium text-negative">{money.compact(spent - allocated)} over</Masked>
                    ) : (
                      <Masked className="shrink-0">{money.compact(allocated - spent)} left</Masked>
                    )}
                  </p>
                </motion.li>
              );
            })}
          </ul>
          {data.length > visible.length ? (
            <MoreLink href="/budgets" count={data.length - visible.length} noun="budget" />
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}
