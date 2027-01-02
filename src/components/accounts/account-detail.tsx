"use client";

import * as React from "react";
import { addMonths, differenceInCalendarDays, format, getDaysInMonth, setDate, startOfDay, subMonths } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesColumn,
  CreditCard,
  Info,
  Landmark,
  LineChart,
  ReceiptText,
  Sparkles,
  Tags,
} from "lucide-react";
import type { AccountWithBalance, TransactionRow as TxRow } from "@/hooks/use-data";
import type { AccountPeriodInsights } from "@/components/accounts/account-insights";
import { RangePicker, customSpan, type RangeValue } from "@/components/dashboard/range-picker";
import { spanLabel } from "@/lib/day-span";
import { TransactionRow } from "@/components/transactions/transaction-row";
import { Hint } from "@/components/kit/hint";
import { Amount, Masked, PrivacyToggle, useMaskedCompact, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { Segmented } from "@/components/kit/segmented";
import { AreaScrub } from "@/components/charts/area-scrub";
import { Waterfall, type WaterfallStep } from "@/components/charts/waterfall";
import { CalendarHeatmap } from "@/components/charts/calendar-heatmap";
import { HalfGauge } from "@/components/charts/half-gauge";
import { Meter } from "@/components/charts/meter";
import { ArcChart } from "@/components/charts/arc-chart";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ACCOUNT_META, nextDayOfMonth, utilizationColor } from "./account-meta";
import type { AccountLedger } from "./use-account-ledger";

type Account = AccountWithBalance & { createdAt: string; openingBalance: string };

/* ── Hero: balance with a scrubbable trend for the range ───────────────── */

export function BalanceHero({
  account,
  balance,
  ledger,
  range,
  onRangeChange,
  className,
}: {
  account: Account;
  balance: number;
  ledger: AccountLedger;
  range: RangeValue;
  onRangeChange: (range: RangeValue) => void;
  className?: string;
}) {
  const money = useMoney();
  const compact = useMaskedCompact();
  const meta = ACCOUNT_META[account.type];
  const [activeIndex, setActiveIndex] = React.useState<number | null>(null);
  const change = ledger.closing - ledger.opening;
  const liability = !meta.asset;
  const good = liability ? change <= 0 : change >= 0;
  // Index 0 of the chart is the opening balance; days follow.
  const active =
    activeIndex == null
      ? null
      : activeIndex === 0
        ? { label: "Opening balance", balance: ledger.opening, count: 0 }
        : ledger.days[activeIndex - 1];
  const canChart = ledger.complete && ledger.days.length > 0;

  return (
    <WidgetCard index={0} label="Balance" className={cn("p-6 md:p-7", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-1">
          <span className="text-sm font-medium text-muted-foreground">
            {liability ? "Outstanding" : "Current balance"}
          </span>
          <PrivacyToggle />
        </div>
        <RangePicker value={range} onChange={onRangeChange} />
      </div>

      <Amount
        value={balance}
        delay={0.15}
        className="mt-2 text-[clamp(2rem,7.5cqw,3.25rem)] font-semibold leading-none tracking-[-0.04em]"
      />

      {/* Readout: the range change, or the scrubbed day. */}
      <div className="mt-3 min-h-[24px]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {active ? (
            <motion.p
              key="scrub"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              className="text-sm text-muted-foreground"
            >
              <span className="font-medium text-foreground">{active.label}</span> ·{" "}
              <Masked className="tabular font-semibold text-foreground">{money.format(active.balance)}</Masked>
              {active.count > 0 ? ` · ${active.count} transaction${active.count === 1 ? "" : "s"}` : ""}
            </motion.p>
          ) : ledger.isLoading ? (
            <motion.span key="loading" className="shimmer block h-5 w-48 rounded-full" />
          ) : (
            <motion.p
              key="change"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12 }}
              className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
            >
              <span
                className={cn(
                  "tabular inline-flex items-center gap-0.5 rounded-full py-0.5 pl-1.5 pr-2.5 text-xs font-semibold",
                  change === 0 && "!hidden",
                  change === 0
                    ? "bg-muted text-muted-foreground"
                    : good
                      ? "bg-positive-fill/15 text-positive"
                      : "bg-negative-fill/15 text-negative",
                )}
              >
                {change >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownLeft className="h-3.5 w-3.5" />}
                <Masked>
                  {change > 0 ? "+" : ""}
                  {money.format(change)}
                </Masked>
              </span>
              {change === 0
                ? `No change over ${rangeName(range)}`
                : `${liability ? (change < 0 ? "less owed" : "more owed") : "change"} over ${rangeName(range)}`}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-5 flex-1">
        {ledger.isLoading ? (
          <div className="shimmer h-[190px] rounded-2xl" />
        ) : !ledger.complete ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<LineChart />}
            title="Too much activity to chart this range"
            description="Pick a shorter range to see the balance day by day."
            className="h-[190px] rounded-2xl border border-dashed border-border"
          />
        ) : canChart ? (
          <AreaScrub
            points={[
              { key: "opening", label: "Start", value: ledger.opening },
              ...ledger.days.map((d) => ({ key: d.key, label: d.label, value: d.balance })),
            ]}
            height={190}
            color={liability ? "hsl(var(--viz-2))" : "hsl(var(--brand))"}
            activeIndex={activeIndex}
            onActiveChange={setActiveIndex}
            formatAxis={compact}
            describe={(p) => `${p.label}: ${money.format(p.value)}`}
            delay={0.25}
            label={`${liability ? "Amount owed" : "Balance"} over ${rangeName(range)}`}
          />
        ) : (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<LineChart />}
            title="Not enough days yet"
            description="The trend appears once this range has more than a day of history."
            className="h-[190px] rounded-2xl border border-dashed border-border"
          />
        )}
      </div>
    </WidgetCard>
  );
}

function rangeName(range: RangeValue) {
  if (range.kind === "WEEK") return "the last 7 days";
  if (range.kind === "MONTH") return "this month";
  if (range.kind === "YEAR") return "this year";
  const span = customSpan(range);
  return span ? spanLabel(span) : "the selected range";
}

/* ── Status: the most useful facts for this kind of account ─────────────── */

export function StatusCard({
  account,
  balance,
  insights,
  className,
}: {
  account: Account;
  balance: number;
  insights: AccountPeriodInsights | null;
  className?: string;
}) {
  const money = useMoney();
  const meta = ACCOUNT_META[account.type];
  const limit = account.creditLimit ? Number(account.creditLimit) : null;

  const facts: Array<{ label: string; value: React.ReactNode }> = [{ label: "Currency", value: account.currency }];
  if (account.institution) facts.push({ label: "Institution", value: account.institution });

  if (account.type === "CREDIT") {
    const util = limit && limit > 0 ? balance / limit : null;
    const available = limit === null ? null : limit - balance;
    const due = account.dueDay ? nextDayOfMonth(account.dueDay) : null;
    const cycle = account.statementDay ? statementCycle(account.statementDay) : null;
    return (
      <WidgetCard index={1} label="Card status" className={className}>
        <WidgetHeader icon={<CreditCard />} tint="violet" title="Card status" subtitle="Limit, cycle and due date" />
        {util !== null && limit ? (
          <div className="relative mx-auto mt-4 w-full max-w-[230px]">
            <HalfGauge value={util} color={utilizationColor(util)} delay={0.3} marker={0.3} />
            <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
              <span className="tabular text-[30px] font-semibold leading-none tracking-[-0.03em]">
                {formatPercent(util, 0)}
              </span>
              <span className="mt-1 text-[11px] text-muted-foreground">of limit used · tick at 30%</span>
            </div>
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            Add a credit limit to see utilization.
          </p>
        )}
        <dl className="mt-5 grid grid-cols-2 gap-3">
          <Fact label="Available" value={available !== null ? <Masked>{money.format(available)}</Masked> : "—"} />
          <Fact label="Limit" value={limit !== null ? <Masked>{money.format(limit)}</Masked> : "—"} />
          <Fact
            label="Next due"
            value={due ? `${format(due.date, "MMM d")} · ${due.days === 0 ? "today" : `${due.days}d`}` : "—"}
            tone={due && due.days <= 3 ? "text-caution" : undefined}
          />
          <Fact label="Statement day" value={account.statementDay ?? "—"} />
        </dl>
        {cycle ? (
          <div className="mt-auto pt-5">
            <div className="flex justify-between text-[11px] text-muted-foreground">
              <span>Statement cycle</span>
              <span className="tabular">
                Day {cycle.elapsed + 1} of {cycle.length}
              </span>
            </div>
            <Meter
              className="mt-1.5"
              value={(cycle.elapsed + 1) / cycle.length}
              color="hsl(var(--viz-2))"
              label="Statement cycle progress"
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">Next statement {format(cycle.next, "MMM d")}</p>
          </div>
        ) : null}
        {account.notes ? (
          <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">{account.notes}</p>
        ) : null}
      </WidgetCard>
    );
  }

  if (account.type === "LOAN") {
    const principal = Number(account.openingBalance);
    const paid = principal > 0 ? Math.min(1, Math.max(0, (principal - balance) / principal)) : 0;
    const due = account.dueDay ? nextDayOfMonth(account.dueDay) : null;
    return (
      <WidgetCard index={1} label="Repayment" className={className}>
        <WidgetHeader icon={<Landmark />} tint="sky" title="Repayment" subtitle="How much of the loan is paid off" />
        <div className="relative mx-auto mt-4 w-full max-w-[230px]">
          <HalfGauge value={paid} color="hsl(var(--positive-fill))" delay={0.3} />
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
            <span className="tabular text-[30px] font-semibold leading-none tracking-[-0.03em]">
              {formatPercent(paid, 0)}
            </span>
            <span className="mt-1 text-[11px] text-muted-foreground">paid off</span>
          </div>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3">
          <Fact label="Original" value={<Masked>{money.format(principal)}</Masked>} />
          <Fact label="Remaining" value={<Masked>{money.format(balance)}</Masked>} />
          <Fact label="Next due" value={due ? `${format(due.date, "MMM d")} · ${due.days}d` : "—"} />
          <Fact label="Currency" value={account.currency} />
        </dl>
        {account.notes ? (
          <p className="mt-auto border-t border-border pt-4 text-xs text-muted-foreground">{account.notes}</p>
        ) : null}
      </WidgetCard>
    );
  }

  if (account.type === "SAVINGS") {
    const rate = Number(account.savingsInterestRate) || 0;
    const frequency = account.savingsInterestFrequency ?? "QUARTERLY";
    const payoutsPerYear = frequency === "MONTHLY" ? 12 : 4;
    facts.push({ label: "Opened", value: format(new Date(account.createdAt), "MMM yyyy") });
    return (
      <WidgetCard index={1} label="Interest" className={className}>
        <WidgetHeader icon={<Sparkles />} tint="amber" title="Interest" subtitle="What this account earns" />
        <div className="mt-5 flex items-end gap-2">
          <span className="tabular text-[40px] font-semibold leading-none tracking-[-0.04em]">
            {account.savingsInterestRate ?? "—"}
            {account.savingsInterestRate ? <span className="text-xl">%</span> : null}
          </span>
          <span className="pb-1 text-xs text-muted-foreground">
            p.a. · {(account.savingsInterestFrequency ?? "QUARTERLY").toLowerCase()}
          </span>
        </div>
        {insights ? (
          <div className="mt-4 rounded-2xl border border-border p-3">
            <p className="text-[11px] text-muted-foreground">
              Interest credited ·{" "}
              {insights.range.kind === "CUSTOM" ? insights.range.label : insights.range.label.toLowerCase()}
            </p>
            <Amount
              value={insights.interestCredited}
              className="mt-0.5 text-lg font-semibold text-positive"
              rollIn={false}
            />
          </div>
        ) : null}
        {rate > 0 && balance > 0 ? (
          <div className="mt-3 rounded-2xl bg-muted p-3">
            <p className="text-[11px] text-muted-foreground">Estimate at today&apos;s balance</p>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <Masked className="tabular truncate text-sm font-semibold">
                ≈ {money.format((balance * rate) / 100)} a year
              </Masked>
              <Masked className="tabular shrink-0 text-[11px] text-muted-foreground">
                {money.compact((balance * rate) / 100 / payoutsPerYear)} per payout
              </Masked>
            </div>
          </div>
        ) : null}
        <dl className="mt-auto grid grid-cols-2 gap-3 pt-5">
          {facts.map((f) => (
            <Fact key={f.label} label={f.label} value={f.value} />
          ))}
        </dl>
        {account.notes ? (
          <p className="mt-4 border-t border-border pt-4 text-xs text-muted-foreground">{account.notes}</p>
        ) : null}
      </WidgetCard>
    );
  }

  facts.push({ label: "Added", value: format(new Date(account.createdAt), "MMM yyyy") });
  facts.push({ label: "Type", value: meta.label });
  return (
    <WidgetCard index={1} label="Details" className={className}>
      <WidgetHeader icon={<Info />} tint={meta.tint} title="Details" subtitle="About this account" />
      <dl className="mt-5 grid grid-cols-2 gap-3">
        {facts.map((f) => (
          <Fact key={f.label} label={f.label} value={f.value} />
        ))}
      </dl>
      {account.notes ? (
        <p className="mt-auto border-t border-border pt-4 text-xs text-muted-foreground">{account.notes}</p>
      ) : null}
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

/**
 * Where today sits in the statement cycle. The statement date is the cycle's
 * last day (its charges are on that statement), matching the Statements card.
 */
function statementCycle(day: number) {
  const today = startOfDay(new Date());
  const onDay = (base: Date) => setDate(base, Math.min(day, getDaysInMonth(base)));
  let next = onDay(today);
  if (next < today) next = onDay(addMonths(today, 1));
  const last = onDay(subMonths(next, 1));
  return {
    next,
    length: Math.max(1, differenceInCalendarDays(next, last)),
    elapsed: Math.max(0, differenceInCalendarDays(today, last) - 1),
  };
}

/* ── Period tiles ─────────────────────────────────────────────────────── */

export function PeriodTiles({
  account,
  balance,
  insights,
  ledger,
}: {
  account: Account;
  balance: number;
  insights: AccountPeriodInsights | null;
  ledger: AccountLedger;
}) {
  const limit = account.creditLimit ? Number(account.creditLimit) : null;
  const b = ledger.buckets;
  type Tile = { label: string; value: number | string | null; tint: Tint; icon: React.ReactNode };
  let tiles: Tile[];

  if (account.type === "CREDIT" && insights) {
    tiles = [
      { label: "Card spend", value: insights.cardSpend, tint: "negative", icon: <CreditCard /> },
      { label: "Payments received", value: insights.paymentsReceived, tint: "positive", icon: <ArrowDownLeft /> },
      { label: "Refunds & credits", value: insights.refundsReceived, tint: "sky", icon: <ReceiptText /> },
      {
        label: "Available credit",
        value: limit === null ? null : Math.max(0, limit - balance),
        tint: "violet",
        icon: <Landmark />,
      },
    ];
  } else if (account.type === "SAVINGS" && insights) {
    tiles = [
      { label: "Total credited", value: insights.totalCredits, tint: "positive", icon: <ArrowDownLeft /> },
      { label: "Total debited", value: insights.totalDebits, tint: "negative", icon: <ArrowUpRight /> },
      { label: "Income received", value: insights.incomeReceived, tint: "sky", icon: <Landmark /> },
      { label: "Interest credited", value: insights.interestCredited, tint: "amber", icon: <Sparkles /> },
    ];
  } else if (account.type === "LOAN") {
    tiles = [
      { label: "Payments made", value: b.paymentsReceived?.total ?? 0, tint: "positive", icon: <ArrowDownLeft /> },
      { label: "Outstanding", value: balance, tint: "negative", icon: <Landmark /> },
      { label: "Original principal", value: account.openingBalance, tint: "sky", icon: <ReceiptText /> },
      { label: "Transactions", value: String(ledger.transactionCount), tint: "violet", icon: <ChartNoAxesColumn /> },
    ];
  } else {
    const moneyIn = (b.income?.total ?? 0) + (b.transfersIn?.total ?? 0) + (b.duesIn?.total ?? 0);
    const moneyOut =
      (b.spending?.total ?? 0) +
      (b.invested?.total ?? 0) +
      (b.transfersOut?.total ?? 0) +
      (b.payments?.total ?? 0) +
      (b.duesOut?.total ?? 0);
    tiles = [
      { label: "Money in", value: moneyIn, tint: "positive", icon: <ArrowDownLeft /> },
      { label: "Money out", value: moneyOut, tint: "negative", icon: <ArrowUpRight /> },
      { label: "Net change", value: moneyIn - moneyOut, tint: "sky", icon: <ChartNoAxesColumn /> },
      { label: "Transactions", value: String(ledger.transactionCount), tint: "violet", icon: <ReceiptText /> },
    ];
  }

  return (
    <section aria-label="Account period summary" className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
      {tiles.map((tile, i) => (
        <WidgetCard key={tile.label} index={2 + i} label={tile.label} className="p-4 md:p-5">
          <div className="flex items-center gap-2">
            <IconChip icon={tile.icon} tint={tile.tint} size="sm" />
            <span className="line-clamp-2 text-xs font-medium leading-tight text-muted-foreground">{tile.label}</span>
          </div>
          {typeof tile.value === "string" && tile.label === "Transactions" ? (
            <p className="tabular mt-3 text-xl font-semibold tracking-[-0.02em] md:text-2xl">{tile.value}</p>
          ) : (
            <Amount
              value={tile.value ?? 0}
              delay={0.2 + i * 0.05}
              className="mt-3 text-xl font-semibold tracking-[-0.02em] md:text-2xl"
            />
          )}
        </WidgetCard>
      ))}
    </section>
  );
}

/* ── Movement waterfall ─────────────────────────────────────────────────── */

export function MovementCard({
  account,
  ledger,
  className,
}: {
  account: Account;
  ledger: AccountLedger;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const liability = !ACCOUNT_META[account.type].asset;
  const b = ledger.buckets;

  const moves: Array<{ key: string; label: string; value: number }> =
    account.type === "CREDIT"
      ? [
          { key: "spend", label: "Spend", value: b.spend?.total ?? 0 },
          { key: "paid", label: "Payments", value: -(b.paymentsReceived?.total ?? 0) },
          { key: "refunds", label: "Refunds", value: -(b.refunds?.total ?? 0) },
        ]
      : account.type === "LOAN"
        ? [{ key: "paid", label: "Payments", value: -(b.paymentsReceived?.total ?? 0) }]
        : [
            { key: "income", label: "Income", value: b.income?.total ?? 0 },
            { key: "in", label: "Transfers in", value: b.transfersIn?.total ?? 0 },
            { key: "spending", label: "Spending", value: -(b.spending?.total ?? 0) },
            { key: "invested", label: "Invested", value: -(b.invested?.total ?? 0) },
            { key: "out", label: "Transfers out", value: -(b.transfersOut?.total ?? 0) },
            { key: "payments", label: "Bill payments", value: -(b.payments?.total ?? 0) },
            { key: "duesIn", label: "Dues in", value: b.duesIn?.total ?? 0 },
            { key: "duesOut", label: "Dues out", value: -(b.duesOut?.total ?? 0) },
          ];
  const visibleMoves = moves.filter((m) => m.value !== 0);
  const steps: WaterfallStep[] = [
    {
      key: "open",
      label: "Opening",
      value: ledger.opening,
      total: true,
      caption: <Masked>{money.compact(ledger.opening)}</Masked>,
    },
    ...visibleMoves.map((m) => ({
      ...m,
      caption: (
        <Masked>
          {m.value > 0 ? "+" : "−"}
          {money.compact(Math.abs(m.value))}
        </Masked>
      ),
    })),
    {
      key: "close",
      label: "Closing",
      value: ledger.closing,
      total: true,
      caption: <Masked>{money.compact(ledger.closing)}</Masked>,
    },
  ];
  const focus = steps.find((s) => s.key === active);

  return (
    <WidgetCard index={6} label="Where the balance went" className={className}>
      <WidgetHeader
        icon={<ChartNoAxesColumn />}
        tint="brand"
        title={liability ? "What changed the debt" : "Where the balance went"}
        subtitle="Opening to closing, movement by movement"
      />
      <div className="mt-3 min-h-[20px] text-xs text-muted-foreground" aria-live="polite">
        {focus ? (
          <>
            <span className="font-medium text-foreground">{focus.label}</span> ·{" "}
            <Masked className="tabular font-semibold text-foreground">
              {focus.total
                ? money.format(focus.value)
                : `${focus.value > 0 ? "+" : "−"}${money.format(Math.abs(focus.value))}`}
            </Masked>
          </>
        ) : visibleMoves.length > 0 && ledger.complete && !ledger.isLoading ? (
          <Hint hover="Hover a bar to read it" touch="Tap a bar to read it" />
        ) : null}
      </div>
      <div className="mt-3 flex-1">
        {ledger.isLoading ? (
          <div className="shimmer h-[240px] rounded-2xl" />
        ) : !ledger.complete ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<ChartNoAxesColumn />}
            title="Too much activity for this range"
            description="Pick a shorter range to break it down."
          />
        ) : visibleMoves.length === 0 ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<ChartNoAxesColumn />}
            title="No money moved"
            description="Nothing changed this balance in the selected range."
          />
        ) : (
          <Waterfall
            steps={steps}
            height={200}
            invert={liability}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3}
            label={`${liability ? "Debt" : "Balance"} from ${money.format(ledger.opening)} to ${money.format(ledger.closing)}`}
          />
        )}
      </div>
    </WidgetCard>
  );
}

/* ── Spending by category: ranked bars ──────────────────────────────────── */

export function CategoriesCard({
  ledger,
  insights,
  className,
}: {
  ledger: AccountLedger;
  insights: AccountPeriodInsights | null;
  className?: string;
}) {
  const money = useMoney();
  const fromLedger = ledger.complete ? ledger.categories : [];
  const rows =
    fromLedger.length > 0
      ? fromLedger
      : (insights?.topCategories ?? []).map((c) => ({
          id: c.categoryId,
          name: c.name,
          color: c.color,
          amount: Number(c.amount),
        }));
  const exp = ledger.complete ? ledger.expenses : null;
  return (
    <BreakdownCard
      index={7}
      title="Spending by category"
      subtitle="Expenses paid from this account"
      icon={<Tags />}
      tint="pink"
      rows={rows}
      isLoading={ledger.isLoading}
      totalLabel="Total spent"
      noun={["category", "categories"]}
      chartLabel="Spending split by category"
      shareOf="spending"
      emptyTitle="No spending in this range"
      emptyDescription="Expenses paid from this account will rank here by category."
      className={className}
      facts={
        exp && exp.count > 0 ? (
          <>
            <Fact label="Expenses" value={exp.count} />
            <Fact label="Average" value={<Masked>{money.compact(exp.total / exp.count)}</Masked>} />
            <Fact label="Largest" value={<Masked>{money.compact(exp.largest)}</Masked>} />
          </>
        ) : null
      }
    />
  );
}

/* ── Money in by source (savings, cash) ───────────────────────────────── */

export function MoneyInCard({ ledger, className }: { ledger: AccountLedger; className?: string }) {
  const money = useMoney();
  const rows = ledger.complete ? ledger.sources : [];
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const incomeTotal = ledger.buckets.income?.total ?? 0;
  return (
    <BreakdownCard
      index={8}
      title="Money in"
      subtitle="Where this account's money came from"
      icon={<ArrowDownLeft />}
      tint="positive"
      rows={rows}
      isLoading={ledger.isLoading}
      totalLabel="Total received"
      noun={["source", "sources"]}
      chartLabel="Money in split by source"
      shareOf="money in"
      emptyTitle={ledger.complete ? "Nothing came in" : "Too much activity for this range"}
      emptyDescription={
        ledger.complete
          ? "Income and transfers into this account will rank here by source."
          : "Pick a shorter range to break it down."
      }
      className={className}
      facts={
        total > 0 ? (
          <>
            <Fact label="Income" value={<Masked>{money.compact(incomeTotal)}</Masked>} />
            <Fact label="Transfers in" value={<Masked>{money.compact(ledger.buckets.transfersIn?.total ?? 0)}</Masked>} />
            <Fact label="Income share" value={formatPercent(total > 0 ? incomeTotal / total : 0, 0)} />
          </>
        ) : null
      }
    />
  );
}

/* ── Ranked split: ring + bars (shared by the two cards above) ─────────── */

function BreakdownCard({
  index,
  title,
  subtitle,
  icon,
  tint,
  rows,
  isLoading,
  totalLabel,
  noun,
  chartLabel,
  shareOf,
  emptyTitle,
  emptyDescription,
  facts,
  className,
}: {
  index: number;
  title: string;
  subtitle: string;
  icon: React.ReactElement;
  tint: Tint;
  rows: Array<{ id: string; name: string; color: string | null; amount: number }>;
  isLoading: boolean;
  totalLabel: string;
  noun: [string, string];
  chartLabel: string;
  /** Finishes each bar's label: "<name> share of …". */
  shareOf: string;
  emptyTitle: string;
  emptyDescription: string;
  facts: React.ReactNode;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const colored = rows.map((r, i) => ({ ...r, fill: r.color ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length] }));
  const top = colored.slice(0, 5);
  const restRows = colored.slice(5);
  const rest = restRows.reduce((s, r) => s + r.amount, 0);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const max = Math.max(1, ...top.map((r) => r.amount), rest);
  const segments = [
    ...top.map((r) => ({ key: r.id, label: r.name, value: r.amount, color: r.fill })),
    ...(rest > 0
      ? [{ key: "__rest__", label: "Other", value: rest, color: "hsl(var(--muted-foreground) / 0.45)" }]
      : []),
  ];
  const focus = segments.find((s) => s.key === active);

  return (
    <WidgetCard index={index} label={title} className={className}>
      <WidgetHeader icon={icon} tint={tint} title={title} subtitle={subtitle} />
      {isLoading ? (
        <div className="shimmer mt-5 h-[220px] rounded-2xl" />
      ) : rows.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={icon}
          title={emptyTitle}
          description={emptyDescription}
          className="mt-2 flex-1"
        />
      ) : (
        <>
          <div className="mt-5 flex items-center gap-5">
            <ArcChart
              segments={segments}
              sweep={360}
              thickness={14}
              gap={segments.length > 1 ? 4 : 0}
              activeKey={active}
              onActiveChange={setActive}
              delay={0.3}
              className="w-[112px] shrink-0"
              label={chartLabel}
            >
              <span className="tabular text-sm font-semibold">
                {formatPercent(focus ? focus.value / (total || 1) : 1, 0)}
              </span>
            </ArcChart>
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="truncate text-xs text-muted-foreground">{focus ? focus.label : totalLabel}</p>
              <Amount
                value={focus ? focus.value : total}
                className="mt-0.5 text-2xl font-semibold tracking-[-0.025em]"
                delay={0.3}
              />
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {rows.length} {rows.length === 1 ? noun[0] : noun[1]}
              </p>
            </div>
          </div>
          <ul className="mt-5 space-y-3" onPointerLeave={() => setActive(null)}>
            {top.map((row, i) => (
              <li
                key={row.id}
                onPointerEnter={() => setActive(row.id)}
                className={cn("transition-opacity", active && active !== row.id && "opacity-45")}
              >
                <div className="flex items-center gap-2 text-sm">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: row.fill }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                  <span className="tabular shrink-0 text-xs text-muted-foreground">
                    {formatPercent(total > 0 ? row.amount / total : 0, 0)}
                  </span>
                  <Masked className="tabular w-20 shrink-0 text-right text-sm font-semibold">
                    {money.compact(row.amount)}
                  </Masked>
                </div>
                <Meter
                  className="mt-1.5"
                  value={row.amount / max}
                  color={row.fill}
                  delay={0.3 + i * 0.05}
                  label={`${row.name} share of ${shareOf}`}
                />
              </li>
            ))}
            {rest > 0 ? (
              <li className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/45" />
                <span className="flex-1">Other ({restRows.length})</span>
                <Masked className="tabular">{money.compact(rest)}</Masked>
              </li>
            ) : null}
          </ul>
          {facts ? <dl className="mt-auto grid grid-cols-3 gap-3 pt-5">{facts}</dl> : null}
        </>
      )}
    </WidgetCard>
  );
}

const FALLBACK_COLORS = [
  "hsl(var(--viz-1))",
  "hsl(var(--viz-3))",
  "hsl(var(--viz-5))",
  "hsl(var(--viz-4))",
  "hsl(var(--viz-2))",
  "hsl(var(--viz-6))",
];

/* ── Daily activity heatmap ─────────────────────────────────────────────── */

export function ActivityHeatmapCard({
  account,
  ledger,
  className,
}: {
  account: Account;
  ledger: AccountLedger;
  className?: string;
}) {
  const money = useMoney();
  const [mode, setMode] = React.useState<"out" | "in">("out");
  const [active, setActive] = React.useState<string | null>(null);
  const liability = !ACCOUNT_META[account.type].asset;
  const outLabel = liability ? "Charges" : "Money out";
  const inLabel = liability ? "Payments" : "Money in";
  const days = ledger.days.map((d) => {
    const value = mode === "out" ? d.outflow : d.inflow;
    return {
      key: d.key,
      value,
      description: `${d.label}: ${money.format(value)} ${mode === "out" ? outLabel.toLowerCase() : inLabel.toLowerCase()}, ${d.count} transaction${d.count === 1 ? "" : "s"}`,
    };
  });
  const focus = ledger.days.find((d) => d.key === active);
  const activeDays = days.filter((d) => d.value > 0).length;
  const totalMoved = days.reduce((sum, d) => sum + d.value, 0);
  const busiest = ledger.days.reduce<(typeof ledger.days)[number] | null>(
    (best, d) =>
      (mode === "out" ? d.outflow : d.inflow) > (best ? (mode === "out" ? best.outflow : best.inflow) : 0) ? d : best,
    null,
  );

  return (
    <WidgetCard index={8} label="Daily activity" className={className}>
      <WidgetHeader
        icon={<CalendarDays />}
        tint="teal"
        title="Daily activity"
        subtitle="Which days money moved"
        action={
          <Segmented
            size="sm"
            label="Show money out or in"
            value={mode}
            onChange={setMode}
            options={[
              { value: "out", label: liability ? "Charges" : "Out" },
              { value: "in", label: liability ? "Paid" : "In" },
            ]}
          />
        }
      />
      <div className="mt-3 min-h-[20px] text-xs text-muted-foreground" aria-live="polite">
        {focus ? (
          <>
            <span className="font-medium text-foreground">{focus.label}</span> ·{" "}
            <Masked className="tabular font-semibold text-foreground">
              {money.format(mode === "out" ? focus.outflow : focus.inflow)}
            </Masked>{" "}
            · {focus.count} transaction{focus.count === 1 ? "" : "s"}
          </>
        ) : busiest ? (
          <>
            Busiest day <span className="font-medium text-foreground">{busiest.label}</span> ·{" "}
            <Masked className="tabular">{money.format(mode === "out" ? busiest.outflow : busiest.inflow)}</Masked>
          </>
        ) : (
          "No activity in this range"
        )}
      </div>
      <div className="mt-3 flex-1">
        {ledger.isLoading ? (
          <div className="shimmer h-[220px] rounded-2xl" />
        ) : days.length === 0 ? (
          <EmptyState bare size="compact" art="list" icon={<CalendarDays />} title="No days to show" />
        ) : (
          <CalendarHeatmap
            days={days}
            color={
              mode === "out"
                ? liability
                  ? "hsl(var(--viz-2))"
                  : "hsl(var(--negative-fill))"
                : "hsl(var(--positive-fill))"
            }
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3}
            label={`${mode === "out" ? outLabel : inLabel} by day`}
          />
        )}
      </div>
      {!ledger.isLoading && days.length > 0 ? (
        <dl className="mt-auto grid grid-cols-3 gap-3 pt-5">
          <Fact label="Active days" value={`${activeDays} of ${days.length}`} />
          <Fact
            label="Per active day"
            value={<Masked>{money.compact(activeDays > 0 ? totalMoved / activeDays : 0)}</Masked>}
          />
          <Fact
            label={mode === "out" ? `Total ${outLabel.toLowerCase()}` : `Total ${inLabel.toLowerCase()}`}
            value={<Masked>{money.compact(totalMoved)}</Masked>}
          />
        </dl>
      ) : null}
    </WidgetCard>
  );
}

/* ── Recent activity list ─────────────────────────────────────────────── */

const RECENT_STEP = 8;

export function RecentActivityCard({
  transactions,
  wide = false,
  className,
}: {
  transactions: TxRow[];
  /** Full-width card: on wide screens the list runs in two columns, newest at the top left. */
  wide?: boolean;
  className?: string;
}) {
  const [shown, setShown] = React.useState(RECENT_STEP);
  const visible = transactions.slice(0, shown);
  const rows = Math.ceil(visible.length / 2);
  return (
    <WidgetCard index={9} label="Recent activity" className={className}>
      <WidgetHeader
        icon={<ReceiptText />}
        tint="sky"
        title="Recent activity"
        subtitle="Latest transactions for this account"
      />
      {transactions.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<ReceiptText />}
          title="Quiet so far"
          description="No transactions yet."
          className="mt-2 flex-1"
        />
      ) : (
        <>
          <ul
            className={cn(
              "-mx-2 mt-3",
              wide ? "xl:grid xl:grid-flow-col xl:gap-x-10" : "divide-y divide-border",
            )}
            style={wide ? ({ gridTemplateRows: `repeat(${rows}, auto)` } as React.CSSProperties) : undefined}
          >
            {visible.map((t, i) => (
              <li
                key={t.id}
                className={cn(
                  "px-2",
                  wide && i > 0 && "border-t border-border",
                  wide && i % rows === 0 && "xl:border-t-0",
                )}
              >
                <TransactionRow tx={t} />
              </li>
            ))}
          </ul>
          {transactions.length > shown ? (
            <div className={cn("mt-auto pt-3", wide && "xl:mx-auto xl:w-full xl:max-w-sm")}>
              <Button variant="outline" className="h-9 w-full" onClick={() => setShown((n) => n + RECENT_STEP)}>
                Show more ({transactions.length - shown})
              </Button>
            </div>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}
