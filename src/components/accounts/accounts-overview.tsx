"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight, CreditCard, Scale, ShieldCheck } from "lucide-react";
import type { AccountWithBalance } from "@/hooks/use-data";
import { Amount, Masked, PrivacyToggle, useMoney } from "@/components/kit/money";
import { IconChip, WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Segmented } from "@/components/kit/segmented";
import { Treemap, type TreemapItem } from "@/components/charts/treemap";
import { RadialBars } from "@/components/charts/radial-bars";
import { Meter } from "@/components/charts/meter";
import { EmptyState } from "@/components/ui/empty-state";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ACCOUNT_META, ACCOUNT_TYPES, nextDayOfMonth, utilizationColor } from "./account-meta";

/* ── Balance sheet: net worth with a treemap of every account ──────────── */

export function BalanceSheetCard({
  accounts,
  totalAssets,
  totalLiabilities,
  index = 0,
  className,
}: {
  accounts: AccountWithBalance[];
  totalAssets: number;
  totalLiabilities: number;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [side, setSide] = React.useState<"assets" | "liabilities">("assets");
  const [active, setActive] = React.useState<string | null>(null);
  const net = totalAssets - totalLiabilities;
  const both = totalAssets + totalLiabilities;
  const assetShare = both > 0 ? totalAssets / both : 1;

  // Same split as the totals: overpaid cards count as assets.
  const tiles = React.useMemo<TreemapItem[]>(() => {
    return accounts
      .map((a) => {
        const balance = Number(a.balance);
        const meta = ACCOUNT_META[a.type];
        const value =
          side === "assets" ? (meta.asset ? balance : balance < 0 ? -balance : 0) : meta.asset ? 0 : balance;
        return {
          key: a.id,
          label: a.name,
          value,
          color: meta.color,
          caption: <Masked>{money.compact(value)}</Masked>,
          href: `/accounts/${a.id}`,
        };
      })
      .filter((t) => t.value > 0);
  }, [accounts, side, money]);

  const sideTotal = tiles.reduce((s, t) => s + t.value, 0);
  const focus = accounts.find((a) => a.id === active);
  const focusValue = tiles.find((t) => t.key === active)?.value ?? 0;
  const typesOnSide = ACCOUNT_TYPES.filter((type) =>
    tiles.some((t) => accounts.find((a) => a.id === t.key)?.type === type),
  );

  return (
    <WidgetCard index={index} label="Balance sheet" className={className}>
      <WidgetHeader
        icon={<Scale />}
        tint="brand"
        title="Balance sheet"
        subtitle="What you own and owe, account by account"
        action={<PrivacyToggle />}
      />

      <div className="mt-5 grid gap-x-8 gap-y-4 @[560px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Net worth</p>
          <Amount
            value={net}
            delay={0.2}
            className="mt-0.5 text-[clamp(1.875rem,6.5cqw,2.5rem)] font-semibold leading-tight tracking-[-0.035em]"
          />
        </div>
        <div className="grid grid-cols-2 gap-x-6 @[560px]:contents">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-positive-fill" /> Assets
            </p>
            <Amount value={totalAssets} delay={0.25} className="mt-1 text-lg font-semibold tracking-[-0.02em]" />
          </div>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-negative-fill" /> Liabilities
            </p>
            <Amount value={totalLiabilities} delay={0.3} className="mt-1 text-lg font-semibold tracking-[-0.02em]" />
          </div>
        </div>
      </div>

      <div
        className="mt-4 flex h-2 gap-1"
        role="img"
        aria-label={`Liabilities are ${formatPercent(totalAssets > 0 ? totalLiabilities / totalAssets : 0)} of assets`}
      >
        <motion.span
          className="h-full min-w-[6px] rounded-full bg-positive-fill"
          style={{ flexBasis: 0 }}
          initial={{ flexGrow: 0.5 }}
          animate={{ flexGrow: assetShare }}
          transition={{ type: "spring", stiffness: 90, damping: 18, delay: 0.25 }}
        />
        {totalLiabilities > 0 ? (
          <motion.span
            className="h-full min-w-[6px] rounded-full bg-negative-fill"
            style={{ flexBasis: 0 }}
            initial={{ flexGrow: 0.5 }}
            animate={{ flexGrow: 1 - assetShare }}
            transition={{ type: "spring", stiffness: 90, damping: 18, delay: 0.25 }}
          />
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          size="sm"
          label="Show assets or liabilities"
          value={side}
          onChange={(v) => {
            setSide(v);
            setActive(null);
          }}
          options={[
            { value: "assets", label: "Assets" },
            { value: "liabilities", label: "Liabilities" },
          ]}
        />
        {/* Live readout for the hovered tile. */}
        <div className="min-h-[20px] min-w-0 text-xs" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={focus?.id ?? "all"}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.15 }}
              className="truncate text-muted-foreground"
            >
              {focus ? (
                <>
                  <span className="font-medium text-foreground">{focus.name}</span> ·{" "}
                  <Masked>{money.format(focusValue)}</Masked> ·{" "}
                  {formatPercent(sideTotal > 0 ? focusValue / sideTotal : 0)} of {side}
                </>
              ) : (
                <>
                  {tiles.length} account{tiles.length === 1 ? "" : "s"} · <Masked>{money.compact(sideTotal)}</Masked>
                </>
              )}
            </motion.p>
          </AnimatePresence>
        </div>
      </div>

      <div className="mt-3 flex-1">
        {tiles.length === 0 ? (
          <EmptyState
            bare
            size="compact"
            art="cards"
            icon={side === "assets" ? <Scale /> : <CreditCard />}
            title={side === "assets" ? "No assets to show" : "Nothing owed"}
            description={
              side === "assets"
                ? "Savings, cash and investment balances will fill this map."
                : "Credit cards and loans with a balance will appear here."
            }
            className="h-[220px] rounded-2xl border border-dashed border-border"
          />
        ) : (
          <Treemap
            key={side}
            items={tiles}
            height={232}
            activeKey={active}
            onActiveChange={setActive}
            delay={0.25}
            label={`${side === "assets" ? "Assets" : "Liabilities"} by account`}
          />
        )}
      </div>

      {typesOnSide.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          {typesOnSide.map((type) => (
            <li key={type} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: ACCOUNT_META[type].color }} />
              {ACCOUNT_META[type].plural}
            </li>
          ))}
        </ul>
      ) : null}
    </WidgetCard>
  );
}

/* ── Credit health: one ring per card, overall use in the middle ────────── */

const RING_LIMIT = 4;

export function CreditHealthCard({
  accounts,
  index = 0,
  className,
}: {
  accounts: AccountWithBalance[];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const cards = accounts
    .filter((a) => a.type === "CREDIT" && a.creditLimit && Number(a.creditLimit) > 0)
    .map((a) => {
      const limit = Number(a.creditLimit);
      const balance = Math.max(0, Number(a.balance));
      return { account: a, limit, balance, util: balance / limit };
    })
    .sort((a, b) => b.util - a.util);

  const totalLimit = cards.reduce((s, c) => s + c.limit, 0);
  const totalUsed = cards.reduce((s, c) => s + c.balance, 0);
  const overall = totalLimit > 0 ? totalUsed / totalLimit : 0;
  const ringColors = ["hsl(var(--viz-2))", "hsl(var(--viz-3))", "hsl(var(--viz-6))", "hsl(var(--viz-4))"];
  const ringed = cards.slice(0, RING_LIMIT).map((c, i) => ({ ...c, color: ringColors[i] }));
  const focus = ringed.find((c) => c.account.id === active);

  return (
    <WidgetCard index={index} label="Credit health" className={className}>
      <WidgetHeader
        icon={<ShieldCheck />}
        tint="violet"
        title="Credit health"
        subtitle="How much of your limits you use"
      />

      {cards.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="cards"
          icon={<CreditCard />}
          title="No credit cards yet"
          description="Add a card with its limit to track utilization and due dates."
          className="mt-4 flex-1"
        />
      ) : (
        <>
          <div className="mt-5 flex flex-col items-center gap-5 @[420px]:flex-row @[420px]:items-center">
            <RadialBars
              bars={ringed.map((c) => ({ key: c.account.id, label: c.account.name, value: c.util, color: c.color }))}
              size={168}
              thickness={11}
              gap={5}
              activeKey={active}
              onActiveChange={setActive}
              delay={0.3}
              label={`Overall ${formatPercent(overall, 0)} of credit limits used`}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={focus?.account.id ?? "all"}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.15 }}
                >
                  <p className="tabular text-2xl font-semibold leading-none tracking-tight">
                    {formatPercent(focus ? focus.util : overall, 0)}
                  </p>
                  <p className="mt-1 max-w-[84px] truncate text-[10px] text-muted-foreground">
                    {focus ? focus.account.name : "overall used"}
                  </p>
                </motion.div>
              </AnimatePresence>
            </RadialBars>

            <ul className="w-full min-w-0 flex-1 space-y-1" onPointerLeave={() => setActive(null)}>
              {ringed.map((c) => {
                const due = c.account.dueDay ? nextDayOfMonth(c.account.dueDay) : null;
                return (
                  <li key={c.account.id}>
                    <Link
                      href={`/accounts/${c.account.id}`}
                      onPointerEnter={() => setActive(c.account.id)}
                      onFocus={() => setActive(c.account.id)}
                      onBlur={() => setActive(null)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-sm transition-[background-color,opacity] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active === c.account.id && "bg-muted",
                        active && active !== c.account.id && "opacity-50",
                      )}
                    >
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{c.account.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {due
                            ? `Due ${format(due.date, "MMM d")} · ${due.days === 0 ? "today" : `in ${due.days}d`}`
                            : "No due day set"}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "tabular shrink-0 text-xs font-semibold",
                          c.util >= 0.8 ? "text-negative" : c.util >= 0.5 ? "text-caution" : "text-muted-foreground",
                        )}
                      >
                        {formatPercent(c.util, 0)}
                      </span>
                    </Link>
                  </li>
                );
              })}
              {cards.length > RING_LIMIT ? (
                <li className="px-2 text-[11px] text-muted-foreground">
                  +{cards.length - RING_LIMIT} more card{cards.length - RING_LIMIT === 1 ? "" : "s"} below
                </li>
              ) : null}
            </ul>
          </div>

          <div className="mt-auto grid grid-cols-2 gap-3 pt-5">
            <div className="rounded-2xl border border-border p-3">
              <p className="text-[11px] text-muted-foreground">Total limit</p>
              <Masked className="tabular mt-0.5 block truncate text-sm font-semibold">
                {money.compact(totalLimit)}
              </Masked>
            </div>
            <div className="rounded-2xl border border-border p-3">
              <p className="text-[11px] text-muted-foreground">Available</p>
              <Masked className="tabular mt-0.5 block truncate text-sm font-semibold">
                {money.compact(Math.max(0, totalLimit - totalUsed))}
              </Masked>
            </div>
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", overall <= 0.3 ? "bg-positive-fill" : "bg-caution-fill")} />
            {overall <= 0.3
              ? "Under 30% overall, a healthy level for your credit score."
              : "Above 30% overall. Paying down balances helps your score."}
          </p>
        </>
      )}
    </WidgetCard>
  );
}

/* ── One account in the list ─────────────────────────────────────────────── */

export function AccountTile({
  account,
  shareOfAssets,
  index = 0,
}: {
  account: AccountWithBalance;
  /** This account's share of total assets (asset accounts only). */
  shareOfAssets: number | null;
  index?: number;
}) {
  const money = useMoney();
  const meta = ACCOUNT_META[account.type];
  const Icon = meta.Icon;
  const balance = Number(account.balance);
  const limit = account.creditLimit ? Number(account.creditLimit) : null;
  const utilization = limit && limit > 0 ? balance / limit : null;
  const due = account.dueDay ? nextDayOfMonth(account.dueDay) : null;

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 280, damping: 28, delay: Math.min(index, 12) * 0.035 }}
      className="list-none"
    >
      <Link
        href={`/accounts/${account.id}`}
        className="surface group flex h-full flex-col p-5 transition-[box-shadow,transform] duration-200 hover:shadow-[inset_0_0_0_1px_hsl(var(--foreground)/0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.99] @container"
      >
        <div className="flex items-start gap-3">
          <IconChip icon={<Icon />} tint={meta.tint} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{account.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {account.institution ? `${account.institution} · ${meta.label}` : meta.label}
            </p>
          </div>
          {account.archived ? (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Archived
            </span>
          ) : (
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
          )}
        </div>

        <p className="mt-4 text-[11px] text-muted-foreground">{meta.asset ? "Balance" : "Outstanding"}</p>
        <Amount
          value={balance}
          delay={0.15 + Math.min(index, 12) * 0.035}
          className="text-[clamp(1.375rem,9cqw,1.75rem)] font-semibold leading-tight tracking-[-0.03em]"
        />

        <div className="mt-auto pt-4">
          {utilization !== null && limit ? (
            <>
              <Meter
                value={Math.min(1, Math.max(0, utilization))}
                color={utilizationColor(utilization)}
                label={`${account.name} utilization`}
              />
              <p className="tabular mt-1.5 flex justify-between gap-2 text-[11px] text-muted-foreground">
                <span
                  className={cn(
                    utilization >= 0.8
                      ? "font-medium text-negative"
                      : utilization >= 0.5
                        ? "font-medium text-caution"
                        : "",
                  )}
                >
                  {formatPercent(utilization, 0)} of <Masked>{money.compact(limit)}</Masked>
                </span>
                {due ? <span className="shrink-0">Due {format(due.date, "MMM d")}</span> : null}
              </p>
            </>
          ) : shareOfAssets !== null ? (
            <>
              <Meter
                value={Math.min(1, Math.max(0, shareOfAssets))}
                color={meta.color}
                label={`${account.name} share of assets`}
              />
              <p className="tabular mt-1.5 flex justify-between gap-2 text-[11px] text-muted-foreground">
                <span>{formatPercent(shareOfAssets)} of assets</span>
                {account.type === "SAVINGS" && account.savingsInterestRate ? (
                  <span className="shrink-0">
                    {account.savingsInterestRate}% p.a. ·{" "}
                    {(account.savingsInterestFrequency ?? "QUARTERLY").toLowerCase()}
                  </span>
                ) : null}
              </p>
            </>
          ) : due ? (
            <p className="text-[11px] text-muted-foreground">
              Due {format(due.date, "MMM d")} · {due.days === 0 ? "today" : `in ${due.days}d`}
            </p>
          ) : null}
        </div>
      </Link>
    </motion.li>
  );
}
