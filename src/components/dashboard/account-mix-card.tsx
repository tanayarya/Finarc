"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Banknote, Building2, ChartNoAxesCombined, CreditCard, Landmark, PiggyBank } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Masked, useMoney } from "@/components/kit/money";
import { EmptyNote, WidgetCard, WidgetHeader, WidgetLink } from "@/components/kit/widget";
import { StackBar } from "@/components/charts/stack-bar";
import { vizColor } from "@/components/charts/palette";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

const TYPE_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; liability?: boolean }> = {
  SAVINGS: { label: "Savings", icon: PiggyBank },
  CASH: { label: "Cash", icon: Banknote },
  INVESTMENT: { label: "Investment", icon: ChartNoAxesCombined },
  CREDIT: { label: "Credit card · owed", icon: CreditCard, liability: true },
  LOAN: { label: "Loan · owed", icon: Landmark, liability: true },
};

const MAX_TILES = 8;

export function AccountMixCard({
  data,
  index = 0,
  className,
}: {
  data: DashboardData["accountDistribution"];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);

  const items = React.useMemo(() => {
    let assetIndex = 0;
    return data.map((a) => {
      const meta = TYPE_META[a.type] ?? { label: a.type, icon: Building2 };
      const color = meta.liability ? "hsl(var(--negative-fill))" : vizColor(assetIndex++);
      return { ...a, meta, color };
    });
  }, [data]);

  const tiles = items.slice(0, MAX_TILES);
  const hidden = items.length - tiles.length;

  return (
    <WidgetCard index={index} label="Account distribution" className={className}>
      <WidgetHeader
        icon={<Landmark />}
        tint="sky"
        title="Where your money lives"
        subtitle="Balance spread across accounts"
        action={<WidgetLink href="/accounts">Accounts</WidgetLink>}
      />

      {items.length === 0 ? (
        <EmptyNote className="mt-5" title="No assets yet" description="Add an account to see your distribution." />
      ) : (
        <>
          <StackBar
            className="mt-5"
            height={14}
            delay={0.3}
            activeKey={active}
            onActiveChange={setActive}
            label="Share of balance by account"
            items={items.map((a) => ({
              key: a.accountId,
              label: a.name,
              value: a.amount,
              color: a.color,
              striped: a.meta.liability,
            }))}
          />

          <ul
            className="mt-5 grid grid-cols-1 gap-2 @[520px]:grid-cols-2 @[880px]:grid-cols-4"
            onPointerLeave={() => setActive(null)}
          >
            {tiles.map((a, i) => {
              const Icon = a.meta.icon;
              return (
                <motion.li
                  key={a.accountId}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: active && active !== a.accountId ? 0.5 : 1, y: 0 }}
                  transition={{ delay: active === null ? 0.35 + i * 0.04 : 0, duration: 0.2 }}
                  onPointerEnter={() => setActive(a.accountId)}
                >
                  <Link
                    href={`/accounts/${a.accountId}`}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl bg-muted p-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active === a.accountId && "bg-muted"
                    )}
                  >
                    <span
                      className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl"
                      style={{ color: a.color }}
                      aria-hidden
                    >
                      <span className="absolute inset-0 rounded-xl opacity-15" style={{ background: a.color }} />
                      <Icon className="relative h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{a.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{a.meta.label}</span>
                    </span>
                    <span className="min-w-0 text-right">
                      <Masked className={cn("tabular block truncate text-sm font-semibold", a.meta.liability && "text-negative")}>
                        {money.compact(a.amount)}
                      </Masked>
                      <span className="tabular block text-[11px] text-muted-foreground">{formatPercent(a.share)}</span>
                    </span>
                  </Link>
                </motion.li>
              );
            })}
          </ul>
          {hidden > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              +{hidden} more account{hidden === 1 ? "" : "s"} in the bar above
            </p>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}
