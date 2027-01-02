"use client";

import * as React from "react";
import useSWR from "swr";
import type { AccountWithBalance, TransactionRow } from "@/hooks/use-data";
import type { RangeValue } from "@/components/dashboard/range-picker";
import { eachFinanceDay, financeDayKey, financeDayLabel, financeDayOf, rangeForKind } from "@/lib/finance/dates";
import { classifyForAccount, isLiabilityType, type LedgerBucket } from "@/lib/finance/ledger-effect";

export interface LedgerDay {
  key: string;
  label: string;
  /** Balance (or amount owed) at the end of the day. */
  balance: number;
  inflow: number;
  outflow: number;
  count: number;
}

export interface AccountLedger {
  isLoading: boolean;
  /** False when the period has more transactions than the server hands over at once. */
  complete: boolean;
  from: Date;
  to: Date;
  opening: number;
  closing: number;
  days: LedgerDay[];
  buckets: Partial<Record<LedgerBucket, { total: number; count: number }>>;
  categories: Array<{ id: string; name: string; color: string | null; amount: number }>;
  /** Where money arriving in an asset account came from (income by category, transfers by account, …). */
  sources: Array<{ id: string; name: string; color: string | null; amount: number }>;
  /** Plain expenses (not investment buys) in the range. */
  expenses: { count: number; total: number; largest: number };
  transactionCount: number;
}

/**
 * Replays this account's ledger for the selected range from transactions the
 * app already serves: the current balance minus every movement after a day is
 * that day's closing balance. Read-only; nothing is written.
 */
export function useAccountLedger(
  account: Pick<AccountWithBalance, "id" | "type"> | undefined,
  currentBalance: number,
  range: RangeValue,
): AccountLedger {
  const { from, to } = React.useMemo(
    () =>
      rangeForKind(range.kind, {
        from: range.from && financeDayOf(range.from),
        to: range.to && financeDayOf(range.to),
      }),
    // Day-granular: re-derive only when the selection changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [range.kind, range.from?.getTime(), range.to?.getTime()],
  );

  const query = account
    ? new URLSearchParams({ accountId: account.id, from: from.toISOString(), view: "summary" }).toString()
    : "";
  const { data, isLoading } = useSWR<{ items: TransactionRow[]; total: number }>(
    account ? `/api/transactions?${query}` : null,
    { keepPreviousData: true },
  );

  return React.useMemo<AccountLedger>(() => {
    const empty: AccountLedger = {
      isLoading: isLoading || !data,
      complete: true,
      from,
      to,
      opening: currentBalance,
      closing: currentBalance,
      days: [],
      buckets: {},
      categories: [],
      sources: [],
      expenses: { count: 0, total: 0, largest: 0 },
      transactionCount: 0,
    };
    if (!account || !data || !Array.isArray(data.items)) return empty;

    const complete = data.total <= data.items.length;
    let afterRange = 0;
    let inRangeTotal = 0;
    let transactionCount = 0;
    const perDay = new Map<string, { delta: number; inflow: number; outflow: number; count: number }>();
    const buckets: AccountLedger["buckets"] = {};
    const categories = new Map<string, { id: string; name: string; color: string | null; amount: number }>();
    const sources = new Map<string, { id: string; name: string; color: string | null; amount: number }>();
    const addSource = (id: string, name: string, color: string | null, amount: number) => {
      const current = sources.get(id) ?? { id, name, color, amount: 0 };
      current.amount += amount;
      sources.set(id, current);
    };
    const liability = isLiabilityType(account.type);
    const expenses = { count: 0, total: 0, largest: 0 };

    for (const tx of data.items) {
      const effect = classifyForAccount(account, tx);
      if (!effect) continue;
      const when = new Date(tx.occurredAt);
      if (when > to) {
        afterRange += effect.delta;
        continue;
      }
      if (when < from) continue;

      transactionCount += 1;
      inRangeTotal += effect.delta;
      const bucket = (buckets[effect.bucket] ??= { total: 0, count: 0 });
      bucket.total += Math.abs(effect.delta);
      bucket.count += 1;

      // "In" means money arriving (assets) or debt going down (liabilities).
      const arriving = liability ? effect.delta < 0 : effect.delta > 0;
      const day = financeDayKey(when);
      const entry = perDay.get(day) ?? { delta: 0, inflow: 0, outflow: 0, count: 0 };
      entry.delta += effect.delta;
      entry.count += 1;
      if (arriving) entry.inflow += Math.abs(effect.delta);
      else entry.outflow += Math.abs(effect.delta);
      perDay.set(day, entry);

      if (!liability && effect.delta > 0) {
        const amount = Math.abs(effect.delta);
        if (effect.bucket === "income" && tx.trade) addSource("__investments__", "Investments", null, amount);
        else if (effect.bucket === "income")
          addSource(tx.category?.id ?? "__income__", tx.category?.name ?? "Other income", tx.category?.color ?? null, amount);
        else if (effect.bucket === "transfersIn")
          addSource(`from:${tx.fromAccount?.id ?? "?"}`, `From ${tx.fromAccount?.name ?? "another account"}`, null, amount);
        else if (effect.bucket === "duesIn") addSource("__dues__", "Dues", null, amount);
        else addSource(`__${effect.bucket}__`, "Other", null, amount);
      }

      if (tx.type === "EXPENSE" && !tx.trade && !tx.dueId) {
        const amount = Number(tx.amount) || 0;
        expenses.count += 1;
        expenses.total += amount;
        expenses.largest = Math.max(expenses.largest, amount);
        const id = tx.category?.id ?? "__uncategorized__";
        const current = categories.get(id) ?? {
          id,
          name: tx.category?.name ?? "Uncategorized",
          color: tx.category?.color ?? null,
          amount: 0,
        };
        current.amount += amount;
        categories.set(id, current);
      }
    }

    const closing = currentBalance - afterRange;
    const opening = closing - inRangeTotal;
    const now = new Date();
    const lastDay = to < now ? to : now;
    let running = opening;
    const days: LedgerDay[] = (from <= lastDay ? eachFinanceDay(from, lastDay) : []).map((date) => {
      const key = financeDayKey(date);
      const entry = perDay.get(key);
      running += entry?.delta ?? 0;
      return {
        key,
        label: financeDayLabel(date),
        balance: running,
        inflow: entry?.inflow ?? 0,
        outflow: entry?.outflow ?? 0,
        count: entry?.count ?? 0,
      };
    });

    return {
      isLoading: false,
      complete,
      from,
      to,
      opening,
      closing,
      days,
      buckets,
      categories: Array.from(categories.values()).sort((a, b) => b.amount - a.amount),
      sources: Array.from(sources.values()).sort((a, b) => b.amount - a.amount),
      expenses,
      transactionCount,
    };
  }, [account, data, isLoading, currentBalance, from, to]);
}
