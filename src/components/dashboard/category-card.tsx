"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { PieChart } from "lucide-react";
import type { DashboardData } from "@/hooks/use-data";
import { Amount, Masked, useMoney } from "@/components/kit/money";
import { EmptyNote, WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { ArcChart, type ArcSegment } from "@/components/charts/arc-chart";
import { vizColor } from "@/components/charts/palette";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/lib/format";

const TOP = 5;

export function CategoryCard({
  data,
  index = 0,
  className,
}: {
  data: DashboardData["categoryBreakdown"];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);

  const { segments, total } = React.useMemo(() => {
    const sorted = [...data].sort((a, b) => b.amount - a.amount);
    const head = sorted.slice(0, TOP);
    const rest = sorted.slice(TOP);
    const items: Array<ArcSegment & { share: number; count?: number }> = head.map((c, i) => ({
      key: c.categoryId,
      label: c.name,
      value: c.amount,
      share: c.share,
      color: c.color ?? vizColor(i),
    }));
    if (rest.length > 0) {
      items.push({
        key: "__other",
        label: `Other (${rest.length})`,
        value: rest.reduce((sum, c) => sum + c.amount, 0),
        share: rest.reduce((sum, c) => sum + c.share, 0),
        color: "hsl(var(--muted-foreground) / 0.45)",
      });
    }
    return { segments: items, total: data.reduce((sum, c) => sum + c.amount, 0) };
  }, [data]);

  const focus = segments.find((s) => s.key === active) ?? null;

  return (
    <WidgetCard index={index} label="Spending by category" className={className}>
      <WidgetHeader icon={<PieChart />} tint="violet" title="Spending by category" subtitle="Where your money goes" />

      {segments.length === 0 ? (
        <EmptyNote className="mt-5" title="No spending yet" description="Categorised expenses in this period will show up here." />
      ) : (
        <>
          <div className="mx-auto mt-5 w-full max-w-[300px]">
            <ArcChart
              segments={segments}
              sweep={180}
              thickness={18}
              gap={3.5}
              activeKey={active}
              onActiveChange={setActive}
              delay={0.25 + index * 0.06}
              label={`Spending split across ${segments.length} groups`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={focus?.key ?? "total"}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.16 }}
                  className="flex w-[62%] flex-col items-center"
                >
                  <span className="max-w-full truncate text-xs text-muted-foreground">
                    {focus ? focus.label : "Total spent"}
                  </span>
                  <Amount
                    value={focus ? focus.value : total}
                    rollIn={!focus}
                    delay={0.25 + index * 0.06}
                    className="text-center text-[clamp(1.25rem,7cqw,1.75rem)] font-semibold leading-tight tracking-[-0.025em]"
                  />
                  <span className="text-[11px] text-muted-foreground">
                    {focus ? `${formatPercent(focus.share)} of spending` : `${data.length} categor${data.length === 1 ? "y" : "ies"}`}
                  </span>
                </motion.div>
              </AnimatePresence>
            </ArcChart>
          </div>

          <ul className="mt-5 space-y-1" onPointerLeave={() => setActive(null)}>
            {segments.map((segment, i) => (
              <motion.li
                key={segment.key}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: active && active !== segment.key ? 0.45 : 1, x: 0 }}
                transition={{ delay: active === null ? 0.35 + i * 0.04 : 0, duration: 0.2 }}
                onPointerEnter={() => setActive(segment.key)}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors",
                  active === segment.key && "bg-muted"
                )}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: segment.color }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-sm">{segment.label}</span>
                <span className="tabular shrink-0 text-xs text-muted-foreground">{formatPercent(segment.share, 0)}</span>
                <Masked className="tabular w-[92px] shrink-0 truncate text-right text-sm font-medium">
                  {money.compact(segment.value)}
                </Masked>
              </motion.li>
            ))}
          </ul>
        </>
      )}
    </WidgetCard>
  );
}
