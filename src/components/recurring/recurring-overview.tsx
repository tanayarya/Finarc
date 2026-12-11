"use client";

import * as React from "react";
import { differenceInCalendarDays, format, startOfDay, subDays, subMonths, subWeeks, subYears } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarRange,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Repeat,
  SkipForward,
  Trash2,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Amount, Masked, PrivacyToggle, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { StackBar } from "@/components/charts/stack-bar";
import { BubbleTimeline } from "@/components/charts/bubble-timeline";
import { Meter } from "@/components/charts/meter";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface RecurringRule {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  amount: string;
  frequency: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  startDate: string;
  endDate: string | null;
  nextRunDate: string;
  status: "ACTIVE" | "PAUSED" | "ENDED";
  description: string | null;
  account: { id: string; name: string } | null;
  toAccount: { id: string; name: string } | null;
  category: { id: string; name: string } | null;
  sipHoldings?: Array<{ id: string; assetClass: string; type: string; name: string }>;
}

export interface PreviewItem {
  ruleId: string;
  name: string;
  type: string;
  amount: string;
  date: string;
}

export interface RuleActions {
  onPause: (r: RecurringRule) => void;
  onSkipNext: (r: RecurringRule) => void;
  onEdit: (r: RecurringRule) => void;
  onDelete: (r: RecurringRule) => void;
}

/* ── Shared helpers ─────────────────────────────────────────────────────── */

type KindKey = "income" | "expense" | "invest" | "transfer";

const KINDS: Record<KindKey, { label: string; tint: Tint; color: string; Icon: LucideIcon }> = {
  income: { label: "Income", tint: "positive", color: "hsl(var(--positive-fill))", Icon: ArrowDownLeft },
  expense: { label: "Expense", tint: "negative", color: "hsl(var(--negative-fill))", Icon: ArrowUpRight },
  invest: { label: "Investment", tint: "teal", color: "hsl(var(--viz-5))", Icon: TrendingUp },
  transfer: { label: "Transfer", tint: "sky", color: "hsl(var(--viz-6))", Icon: ArrowLeftRight },
};

export function kindOf(rule: Pick<RecurringRule, "type" | "sipHoldings">): KindKey {
  if (rule.sipHoldings?.length) return "invest";
  if (rule.type === "INCOME") return "income";
  if (rule.type === "EXPENSE") return "expense";
  return "transfer";
}

export function frequencyText(rule: Pick<RecurringRule, "frequency" | "interval">) {
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[rule.frequency];
  return rule.interval > 1 ? `Every ${rule.interval} ${unit}s` : `Every ${unit}`;
}

/** Average amount per month for a rule, so different schedules compare. */
export function monthlyAmount(rule: Pick<RecurringRule, "amount" | "frequency" | "interval">) {
  const amount = Number(rule.amount) || 0;
  const perMonth = { DAILY: 365 / 12, WEEKLY: 52 / 12, MONTHLY: 1, YEARLY: 1 / 12 }[rule.frequency];
  return (amount * perMonth) / Math.max(1, rule.interval);
}

function countdown(date: Date) {
  const days = differenceInCalendarDays(date, startOfDay(new Date()));
  if (days < 0) return { text: `due ${-days}d ago`, overdue: true };
  if (days === 0) return { text: "today", overdue: false };
  if (days === 1) return { text: "tomorrow", overdue: false };
  return { text: `in ${days}d`, overdue: false };
}

/** How far today sits between the previous run and the next one (0..1). */
function cycleProgress(rule: RecurringRule) {
  const next = new Date(rule.nextRunDate);
  const n = Math.max(1, rule.interval);
  const prev =
    rule.frequency === "DAILY"
      ? subDays(next, n)
      : rule.frequency === "WEEKLY"
        ? subWeeks(next, n)
        : rule.frequency === "MONTHLY"
          ? subMonths(next, n)
          : subYears(next, n);
  const span = next.getTime() - prev.getTime();
  return span > 0 ? Math.min(1, Math.max(0, (Date.now() - prev.getTime()) / span)) : 0;
}

function route(rule: RecurringRule) {
  return [
    rule.account?.name
      ? `${rule.account.name}${rule.type === "TRANSFER" && rule.toAccount ? ` → ${rule.toAccount.name}` : ""}`
      : null,
    rule.category?.name ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const STATUS = {
  ACTIVE: { label: "Active", className: "bg-positive-fill/15 text-positive" },
  PAUSED: { label: "Paused", className: "bg-caution-fill/15 text-caution" },
  ENDED: { label: "Ended", className: "bg-muted text-muted-foreground" },
} as const;

function StatusPill({ status }: { status: RecurringRule["status"] }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", STATUS[status].className)}>
      {STATUS[status].label}
    </span>
  );
}

/* ── Monthly commitments: where recurring income is already spoken for ─── */

export function CommitmentsCard({ rules, className }: { rules: RecurringRule[]; className?: string }) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const live = rules.filter((r) => r.status === "ACTIVE");
  const totals: Record<KindKey, { amount: number; count: number }> = {
    income: { amount: 0, count: 0 },
    expense: { amount: 0, count: 0 },
    invest: { amount: 0, count: 0 },
    transfer: { amount: 0, count: 0 },
  };
  let largest: { name: string; amount: number } | null = null;
  for (const r of live) {
    const k = kindOf(r);
    const m = monthlyAmount(r);
    totals[k].amount += m;
    totals[k].count += 1;
    if ((k === "expense" || k === "invest") && (!largest || m > largest.amount)) largest = { name: r.name, amount: m };
  }
  const committed = totals.expense.amount + totals.invest.amount;
  const income = totals.income.amount;
  const leftOver = income - committed;

  const segments = [
    { key: "expense", label: "Expenses", value: totals.expense.amount, color: KINDS.expense.color },
    { key: "invest", label: "Investments", value: totals.invest.amount, color: KINDS.invest.color },
    ...(leftOver > 0
      ? [{ key: "left", label: "Left over", value: leftOver, color: "hsl(var(--positive-fill))", striped: true }]
      : []),
  ].filter((s) => s.value > 0);

  const legend: Array<{
    key: string;
    label: string;
    amount: number;
    count?: number;
    color: string;
    striped?: boolean;
  }> = [
    { key: "income", label: "Recurring income", amount: income, count: totals.income.count, color: KINDS.income.color },
    {
      key: "expense",
      label: "Expenses",
      amount: totals.expense.amount,
      count: totals.expense.count,
      color: KINDS.expense.color,
    },
    {
      key: "invest",
      label: "Investments",
      amount: totals.invest.amount,
      count: totals.invest.count,
      color: KINDS.invest.color,
    },
    {
      key: "transfer",
      label: "Transfers between accounts",
      amount: totals.transfer.amount,
      count: totals.transfer.count,
      color: KINDS.transfer.color,
    },
  ];

  return (
    <WidgetCard index={0} label="Monthly commitments" className={className}>
      <WidgetHeader
        icon={<Repeat />}
        tint="brand"
        title="Monthly commitments"
        subtitle="Active rules as a monthly average"
        action={<PrivacyToggle />}
      />

      {live.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="cards"
          icon={<Repeat />}
          title="No active rules"
          description="Resume a paused rule or add one to see what each month commits."
          className="mt-2 flex-1"
        />
      ) : (
        <>
          <div className="mt-5">
            <p className="text-xs text-muted-foreground">Committed every month</p>
            <Amount
              value={committed}
              delay={0.2}
              className="mt-0.5 text-[clamp(1.75rem,6cqw,2.25rem)] font-semibold leading-tight tracking-[-0.035em]"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {income > 0 ? (
                <>
                  {formatPercent(committed / income, 0)} of <Masked>{money.compact(income)}</Masked> recurring income
                  {leftOver < 0 ? (
                    <span className="font-medium text-caution">
                      {" "}
                      · over by <Masked>{money.compact(-leftOver)}</Masked>
                    </span>
                  ) : null}
                </>
              ) : (
                "No recurring income set up yet"
              )}
            </p>
          </div>

          {segments.length > 0 ? (
            <StackBar
              items={segments}
              activeKey={active}
              onActiveChange={setActive}
              height={12}
              delay={0.3}
              className="mt-5"
              label="How recurring income is committed each month"
            />
          ) : null}

          <ul className="mt-5 space-y-1" onPointerLeave={() => setActive(null)}>
            {legend.map((row) => (
              <li
                key={row.key}
                onPointerEnter={() => setActive(row.key)}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm transition-[background-color,opacity]",
                  active === row.key && "bg-muted",
                  active && active !== row.key && segments.some((s) => s.key === active) && "opacity-50",
                )}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: row.color }} />
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                {row.count !== undefined ? (
                  <span className="tabular shrink-0 text-[11px] text-muted-foreground">
                    {row.count} rule{row.count === 1 ? "" : "s"}
                  </span>
                ) : null}
                <Masked className="tabular w-24 shrink-0 text-right text-sm font-semibold">
                  {money.compact(row.amount)}/mo
                </Masked>
              </li>
            ))}
          </ul>

          {largest ? (
            <p className="mt-auto pt-4 text-[11px] text-muted-foreground">
              Largest commitment: <span className="font-medium text-foreground">{largest.name}</span> ·{" "}
              <Masked className="tabular">{money.compact(largest.amount)}/mo</Masked>
            </p>
          ) : null}
        </>
      )}
    </WidgetCard>
  );
}

/* ── Next 90 days: every scheduled run on a timeline ────────────────────── */

const HORIZON = 92;

export function ScheduleCard({
  rules,
  preview,
  onOpenSchedule,
  className,
}: {
  rules: RecurringRule[];
  preview: PreviewItem[] | undefined;
  onOpenSchedule: () => void;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const today = startOfDay(new Date());
  const byRule = new Map(rules.map((r) => [r.id, r]));

  const events = (preview ?? []).map((p, i) => {
    const rule = byRule.get(p.ruleId);
    const kind = rule ? kindOf(rule) : p.type === "INCOME" ? "income" : p.type === "EXPENSE" ? "expense" : "transfer";
    const date = new Date(p.date);
    return {
      key: `${p.ruleId}-${i}`,
      date,
      value: Number(p.amount) || 0,
      color: KINDS[kind].color,
      kind,
      name: p.name,
      description: `${p.name}, ${KINDS[kind].label.toLowerCase()} of ${money.format(Number(p.amount) || 0)} on ${format(date, "EEE, MMM d")}`,
    };
  });
  const inWindow = events.filter((e) => differenceInCalendarDays(e.date, today) < HORIZON);
  const focus = inWindow.find((e) => e.key === active);
  const next = inWindow.find((e) => differenceInCalendarDays(e.date, today) >= 0);
  const weekOut = inWindow
    .filter((e) => differenceInCalendarDays(e.date, today) < 7 && e.kind !== "income" && e.kind !== "transfer")
    .reduce((s, e) => s + e.value, 0);

  // Month-by-month totals for the window.
  const months = new Map<string, { label: string; inflow: number; outflow: number; count: number }>();
  for (const e of inWindow) {
    const key = format(e.date, "yyyy-MM");
    const m = months.get(key) ?? { label: format(e.date, "MMMM"), inflow: 0, outflow: 0, count: 0 };
    if (e.kind === "income") m.inflow += e.value;
    else if (e.kind !== "transfer") m.outflow += e.value;
    m.count += 1;
    months.set(key, m);
  }

  return (
    <WidgetCard index={1} label="Next 90 days" className={className}>
      <WidgetHeader
        icon={<CalendarRange />}
        tint="violet"
        title="Next 90 days"
        subtitle="Every scheduled run, sized by amount"
        action={
          <Button variant="outline" size="sm" className="h-8 rounded-full" onClick={onOpenSchedule}>
            Full schedule
          </Button>
        }
      />

      <div className="mt-4 min-h-[40px]" aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={focus?.key ?? "summary"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
          >
            {focus ? (
              <>
                <p className="truncate text-sm font-medium">{focus.name}</p>
                <p className="text-xs text-muted-foreground">
                  {format(focus.date, "EEE, MMM d")} · {KINDS[focus.kind].label} ·{" "}
                  <Masked className="tabular font-semibold text-foreground">{money.format(focus.value)}</Masked>
                </p>
              </>
            ) : next ? (
              <>
                <p className="truncate text-sm">
                  Next up: <span className="font-medium">{next.name}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {format(next.date, "EEE, MMM d")} · {countdown(next.date).text} ·{" "}
                  <Masked>{money.format(next.value)}</Masked>
                  {weekOut > 0 ? (
                    <>
                      {" "}
                      · <Masked>{money.compact(weekOut)}</Masked> going out this week
                    </>
                  ) : null}
                </p>
              </>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="mt-3 flex-1">
        {!preview ? (
          <div className="shimmer h-[170px] rounded-2xl" />
        ) : inWindow.length === 0 ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<CalendarRange />}
            title="Nothing scheduled"
            description="Active rules will appear here on the days they run."
            className="h-[170px] rounded-2xl border border-dashed border-border"
          />
        ) : (
          <BubbleTimeline
            events={inWindow}
            start={today}
            days={HORIZON}
            height={170}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.25}
            label="Scheduled runs over the next 90 days"
          />
        )}
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="Legend">
        {(["income", "expense", "invest", "transfer"] as const).map((k) => (
          <li key={k} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: KINDS[k].color }} />
            {KINDS[k].label}
          </li>
        ))}
      </ul>

      {months.size > 0 ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from(months.values())
            .slice(0, 4)
            .map((m) => (
              <div key={m.label} className="min-w-0 rounded-2xl border border-border p-3">
                <dt className="flex justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate">{m.label}</span>
                  <span className="tabular shrink-0">{m.count} runs</span>
                </dt>
                <dd className="mt-1 space-y-0.5">
                  <Masked className="tabular block truncate text-sm font-semibold text-negative">
                    −{money.compact(m.outflow)}
                  </Masked>
                  <Masked className="tabular block truncate text-[11px] text-positive">
                    +{money.compact(m.inflow)}
                  </Masked>
                </dd>
              </div>
            ))}
        </dl>
      ) : null}
    </WidgetCard>
  );
}

/* ── One rule as a card ─────────────────────────────────────────────────── */

export function RuleCard({ rule, index, ...actions }: { rule: RecurringRule; index: number } & RuleActions) {
  const money = useMoney();
  const kind = KINDS[kindOf(rule)];
  const next = new Date(rule.nextRunDate);
  const due = countdown(next);
  const progress = rule.status === "ACTIVE" ? cycleProgress(rule) : 0;

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 280, damping: 28, delay: Math.min(index, 12) * 0.035 }}
      className={cn("surface flex list-none flex-col p-5 @container", rule.status !== "ACTIVE" && "opacity-80")}
    >
      <div className="flex items-start gap-3">
        <IconChip icon={<kind.Icon />} tint={kind.tint} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{rule.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {frequencyText(rule)}
            {route(rule) ? ` · ${route(rule)}` : ""}
          </p>
        </div>
        <StatusPill status={rule.status} />
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-muted-foreground">{kind.label} per run</p>
          <Amount
            value={rule.amount}
            delay={0.15 + Math.min(index, 12) * 0.035}
            className="text-[clamp(1.375rem,9cqw,1.625rem)] font-semibold leading-tight tracking-[-0.03em]"
          />
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-muted-foreground">Next run</p>
          <p className="text-sm font-semibold">{rule.status === "ACTIVE" ? format(next, "MMM d") : "—"}</p>
          {rule.status === "ACTIVE" ? (
            <p className={cn("text-[11px]", due.overdue ? "font-medium text-caution" : "text-muted-foreground")}>
              {due.text}
            </p>
          ) : null}
        </div>
      </div>

      {rule.status === "ACTIVE" ? (
        <Meter
          className="mt-3"
          value={progress}
          color={kind.color}
          delay={0.2 + Math.min(index, 12) * 0.035}
          label={`${rule.name}: ${formatPercent(progress, 0)} of the way to the next run`}
        />
      ) : null}

      <div className="mt-auto pt-4">
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <Masked className="tabular truncate text-xs text-muted-foreground">
            ≈ {money.compact(monthlyAmount(rule))} a month
          </Masked>
          <div className="flex shrink-0 gap-0.5">
            <IconAction
              label={rule.status === "ACTIVE" ? "Pause" : "Resume"}
              onClick={() => actions.onPause(rule)}
              icon={rule.status === "ACTIVE" ? <Pause /> : <Play />}
            />
            {rule.status === "ACTIVE" ? (
              <IconAction label="Skip next" onClick={() => actions.onSkipNext(rule)} icon={<SkipForward />} />
            ) : null}
            <IconAction label="Edit" onClick={() => actions.onEdit(rule)} icon={<Pencil />} />
            <IconAction label="Delete" onClick={() => actions.onDelete(rule)} icon={<Trash2 />} destructive />
          </div>
        </div>
      </div>
    </motion.li>
  );
}

function IconAction({
  label,
  onClick,
  icon,
  destructive,
}: {
  label: string;
  onClick: () => void;
  icon: React.ReactNode;
  destructive?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-8 w-8 rounded-full [&_svg]:h-4 [&_svg]:w-4", destructive && "hover:text-destructive")}
          onClick={onClick}
          aria-label={label}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/* ── Compact list view ─────────────────────────────────────────────────── */

export function RuleRows({ rules, ...actions }: { rules: RecurringRule[] } & RuleActions) {
  const money = useMoney();
  return (
    <section className="surface p-3 md:p-4" aria-label="Recurring rules">
      <div
        className="hidden grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,1fr)_8.5rem_6.5rem_5rem_2.5rem] gap-3 px-3 pb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground lg:grid"
        aria-hidden
      >
        <span />
        <span>Name</span>
        <span>Account</span>
        <span className="text-right">Amount</span>
        <span>Next run</span>
        <span>Status</span>
        <span />
      </div>
      <ul>
        {rules.map((r, i) => {
          const kind = KINDS[kindOf(r)];
          return (
            <motion.li
              key={r.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 30, delay: Math.min(i, 14) * 0.02 }}
              className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto_2.5rem] items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-muted lg:grid-cols-[2.25rem_minmax(0,1.6fr)_minmax(0,1fr)_8.5rem_6.5rem_5rem_2.5rem]"
            >
              <IconChip icon={<kind.Icon />} tint={kind.tint} className="h-9 w-9" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {kind.label} · {frequencyText(r)}
                  <span className="lg:hidden">
                    {r.status === "ACTIVE"
                      ? ` · next ${format(new Date(r.nextRunDate), "MMM d")}`
                      : ` · ${STATUS[r.status].label}`}
                  </span>
                </p>
              </div>
              <p className="hidden truncate text-sm text-muted-foreground lg:block">{r.account?.name ?? "—"}</p>
              <Masked className="tabular whitespace-nowrap text-right text-sm font-semibold">
                {money.format(Number(r.amount))}
              </Masked>
              <p className="hidden text-sm lg:block">
                {r.status === "ACTIVE" ? format(new Date(r.nextRunDate), "MMM d") : "—"}
              </p>
              <span className="hidden lg:block">
                <StatusPill status={r.status} />
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full"
                    aria-label={`Actions for ${r.name}`}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => actions.onPause(r)}>
                    {r.status === "ACTIVE" ? "Pause" : "Resume"}
                  </DropdownMenuItem>
                  {r.status === "ACTIVE" && (
                    <DropdownMenuItem onClick={() => actions.onSkipNext(r)}>Skip next</DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => actions.onEdit(r)}>Edit</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => actions.onDelete(r)} className="text-destructive">
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.li>
          );
        })}
      </ul>
    </section>
  );
}

/* ── Schedule list (the "Full schedule" dialog body) ───────────────────── */

export function ScheduleList({ preview, rules }: { preview: PreviewItem[]; rules: RecurringRule[] }) {
  const money = useMoney();
  const byRule = new Map(rules.map((r) => [r.id, r]));
  const groups: Array<{ key: string; label: string; items: PreviewItem[]; net: number }> = [];
  for (const p of preview) {
    const date = new Date(p.date);
    const key = format(date, "yyyy-MM");
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      g = { key, label: format(date, "MMMM yyyy"), items: [], net: 0 };
      groups.push(g);
    }
    g.items.push(p);
    g.net += p.type === "INCOME" ? Number(p.amount) : -Number(p.amount);
  }
  return (
    <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.label}>
          <div className="sticky top-0 z-[1] flex items-center gap-3 bg-popover/95 py-1.5 backdrop-blur">
            <h4 className="text-xs font-semibold">{g.label}</h4>
            <span className="h-px flex-1 bg-border" aria-hidden />
            <span className="tabular text-[11px] text-muted-foreground">{g.items.length} runs</span>
          </div>
          <ul>
            {g.items.map((p, i) => {
              const rule = byRule.get(p.ruleId);
              const kind =
                KINDS[
                  rule ? kindOf(rule) : p.type === "INCOME" ? "income" : p.type === "EXPENSE" ? "expense" : "transfer"
                ];
              return (
                <li key={`${p.ruleId}-${i}`} className="flex items-center gap-3 py-2 text-sm">
                  <IconChip icon={<kind.Icon />} tint={kind.tint} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{format(new Date(p.date), "EEE, MMM d, yyyy")}</p>
                  </div>
                  <Masked
                    className={cn(
                      "tabular shrink-0 font-semibold",
                      p.type === "INCOME" ? "text-positive" : "text-negative",
                    )}
                  >
                    {p.type === "INCOME" ? "+" : "-"}
                    {money.format(Number(p.amount))}
                  </Masked>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
