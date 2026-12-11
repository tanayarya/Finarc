"use client";

import * as React from "react";
import { motion } from "motion/react";
import { CreditCard, Landmark } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Amount, Masked, useMoney } from "@/components/kit/money";
import { EmptyNote, MoreLink, WidgetCard, WidgetHeader, WidgetLink } from "@/components/kit/widget";
import { Meter } from "@/components/charts/meter";
import { Ring } from "@/components/charts/ring";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

const VISIBLE = 5;

function utilColor(util: number) {
  if (util >= 0.8) return "hsl(var(--negative-fill))";
  if (util >= 0.5) return "hsl(var(--caution-fill))";
  return "hsl(var(--positive-fill))";
}

export function LiabilitiesCard({
  data,
  index = 0,
  className,
}: {
  data: DashboardData["creditObligations"];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const outstanding = data.reduce((sum, c) => sum + Math.max(0, Number(c.balance)), 0);
  const limited = data.filter((c) => c.creditLimit && Number(c.creditLimit) > 0);
  const limit = limited.reduce((sum, c) => sum + Number(c.creditLimit), 0);
  const usedOnLimited = limited.reduce((sum, c) => sum + Math.max(0, Number(c.balance)), 0);
  const overall = limit > 0 ? usedOnLimited / limit : null;

  return (
    <WidgetCard index={index} label="Credit and loans" className={className}>
      <WidgetHeader
        icon={<CreditCard />}
        tint="violet"
        title="Credit & loans"
        subtitle="Outstanding and utilization"
        action={<WidgetLink href="/accounts" />}
      />

      {data.length === 0 ? (
        <EmptyNote className="mt-5" title="No credit or loan accounts" description="Cards and loans you add will show their balance here." />
      ) : (
        <>
          <div className="mt-5 flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">Total outstanding</p>
              <Amount value={outstanding} delay={0.25} className="mt-0.5 text-[clamp(1.375rem,7cqw,1.75rem)] font-semibold tracking-[-0.025em]" />
            </div>
            {overall !== null ? (
              <Ring
                value={overall}
                size={62}
                stroke={7}
                color={utilColor(overall)}
                delay={0.3}
                label={`${formatPercent(overall, 0)} of credit limit used`}
              >
                <span className="tabular text-xs font-semibold">{formatPercent(overall, 0)}</span>
              </Ring>
            ) : null}
          </div>

          {/* Same row rhythm as Budget health so the cards line up side by side. */}
          <ul className="mt-5 space-y-3.5">
            {data.slice(0, VISIBLE).map((c, i) => {
              const limitValue = c.creditLimit ? Number(c.creditLimit) : null;
              const balance = Number(c.balance);
              const util = limitValue && limitValue > 0 ? balance / limitValue : null;
              const Icon = c.type === "LOAN" ? Landmark : CreditCard;
              return (
                <motion.li
                  key={c.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 + i * 0.05 }}
                >
                  <div className="flex items-center gap-2 text-sm">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                    <Masked className="tabular shrink-0 text-sm font-semibold">{money.format(balance)}</Masked>
                  </div>
                  {util !== null ? (
                    <Meter
                      className="mt-1.5"
                      value={Math.min(1, util)}
                      color={utilColor(util)}
                      delay={0.35 + i * 0.05}
                      label={`${c.name} utilization`}
                    />
                  ) : (
                    <div className="mt-1.5 h-1.5" aria-hidden />
                  )}
                  <p className="tabular mt-1 flex justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">
                      {c.type === "LOAN" ? "Loan" : "Credit card"}
                      {c.daysUntilDue != null ? ` · due in ${c.daysUntilDue}d` : ""}
                    </span>
                    {util !== null && limitValue ? (
                      <Masked
                        className={cn(
                          "shrink-0",
                          util >= 0.8 ? "font-medium text-negative" : util >= 0.5 ? "font-medium text-caution" : ""
                        )}
                      >
                        {formatPercent(util, 0)} of {money.compact(limitValue)}
                      </Masked>
                    ) : null}
                  </p>
                </motion.li>
              );
            })}
          </ul>
          {data.length > VISIBLE ? <MoreLink href="/accounts" count={data.length - VISIBLE} noun="account" /> : null}
        </>
      )}
    </WidgetCard>
  );
}
