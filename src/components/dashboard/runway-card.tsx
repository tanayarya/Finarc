"use client";

import * as React from "react";
import { Hourglass, TrendingDown, TrendingUp, WalletCards } from "lucide-react";
import { useCommitmentForecast } from "@/hooks/use-data";
import { Amount, Masked, Num, toNumber, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { HalfGauge } from "@/components/charts/half-gauge";
import { cn } from "@/lib/utils";

/** Months of runway that fill the gauge. */
const FULL_RUNWAY = 12;

export function RunwayCard({ index = 0, className }: { index?: number; className?: string }) {
  const { data, isLoading } = useCommitmentForecast();
  const money = useMoney();
  const delay = 0.2 + index * 0.06;

  if (isLoading || !data) {
    return (
      <WidgetCard index={index} label="Cash runway" className={className}>
        <div className="shimmer h-9 w-40 rounded-full" />
        <div className="shimmer mx-auto mt-6 h-28 w-56 rounded-t-full" />
        <div className="shimmer mt-6 h-12 rounded-2xl" />
        <div className="shimmer mt-3 h-12 rounded-2xl" />
      </WidgetCard>
    );
  }

  const next30Negative = data.next30Days.net.startsWith("-");
  const months = data.runwayMonths;
  const known = toNumber(data.monthlyKnownOutflow);
  const usual = toNumber(data.monthlyUsualSpending);
  const progress = months === null ? 0 : Math.min(months / FULL_RUNWAY, 1);
  const tone =
    months === null
      ? "hsl(var(--viz-5))"
      : months < 3
        ? "hsl(var(--negative-fill))"
        : months < 6
          ? "hsl(var(--caution-fill))"
          : "hsl(var(--positive-fill))";

  return (
    <WidgetCard index={index} label="Cash runway" className={className}>
      <WidgetHeader
        icon={<Hourglass />}
        tint="teal"
        title="Cash runway"
        subtitle="How long your cash would last"
      />

      {/* The gauge takes up any spare height so the card balances its row. */}
      <div className="flex flex-1 items-center py-5">
        <div className="relative mx-auto w-full max-w-[250px]">
          <HalfGauge value={progress} color={tone} delay={delay} />
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
            {months === null ? (
              <span className="text-3xl font-semibold tracking-tight">—</span>
            ) : (
              <span className="text-[34px] font-semibold leading-none tracking-[-0.03em]">
                <Num
                  value={months}
                  format={{
                    maximumFractionDigits: 1,
                    minimumFractionDigits: 1,
                  }}
                  delay={delay}
                />
              </span>
            )}
            <span className="mt-1 text-xs text-muted-foreground">
              {months === null ? "No regular spending yet" : "months of runway"}
            </span>
          </div>
        </div>
      </div>

      <div className="hairline rounded-2xl bg-muted px-4">
        <Row
          icon={<WalletCards />}
          tint="sky"
          label="Liquid now"
          value={<Amount value={data.liquidBalance} delay={delay} className="text-sm font-semibold" />}
          detail={`${data.liquidAccountCount} savings/cash account${data.liquidAccountCount === 1 ? "" : "s"}`}
        />
        <Row
          icon={next30Negative ? <TrendingDown /> : <TrendingUp />}
          tint={next30Negative ? "negative" : "positive"}
          label="Next 30 days"
          value={
            <Amount
              value={data.next30Days.net}
              signDisplay="exceptZero"
              delay={delay}
              className={cn("text-sm font-semibold", next30Negative ? "text-negative" : "text-positive")}
            />
          }
          detail={
            <>
              Projected <Amount value={data.next30Days.projectedBalance} notation="standard" rollIn={false} />
            </>
          }
        />
      </div>
      {months !== null ? (
        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          {known > 0 ? (
            <>
              Bills <Masked className="tabular font-medium text-foreground">{money.compact(known)}</Masked>
              {usual > 0 ? " + usual spending " : null}
            </>
          ) : (
            "Usual spending "
          )}
          {usual > 0 ? (
            <>
              <Masked className="tabular font-medium text-foreground">{money.compact(usual)}</Masked>
            </>
          ) : null}{" "}
          a month
        </p>
      ) : null}
    </WidgetCard>
  );
}

function Row({
  icon,
  tint,
  label,
  value,
  detail,
}: {
  icon: React.ReactNode;
  tint: "sky" | "positive" | "negative";
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 py-3">
      <IconChip icon={icon} tint={tint} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium">{label}</p>
        <p className="truncate text-[11px] text-muted-foreground">{detail}</p>
      </div>
      <div className="min-w-0 max-w-[55%] text-right">{value}</div>
    </div>
  );
}
