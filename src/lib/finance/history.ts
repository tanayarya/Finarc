import type { Account, Transaction, TradeAction } from "@prisma/client";
import { Decimal } from "decimal.js";
import { toMoney, type Money } from "@/lib/money";
import { applyTxnToBalance } from "@/lib/finance/balances";

/**
 * History helpers for the net-worth and balance charts.
 *
 * Both used to re-filter every transaction for every point on the chart, which
 * grows as (points × transactions × accounts). These walk the transactions once,
 * in date order, and read off the running balances at each cut-off.
 */

export type HistoryAccount = Pick<Account, "id" | "type" | "openingBalance">;
export type HistoryTxn = Pick<
  Transaction,
  "type" | "amount" | "accountId" | "fromAccountId" | "toAccountId" | "occurredAt"
>;

/**
 * Balance of every account at each cut-off (inclusive). `cutoffs` must be in
 * ascending order. Returns one map of accountId → balance per cut-off.
 */
export function balancesAtCutoffs(
  accounts: HistoryAccount[],
  txns: HistoryTxn[],
  cutoffs: Date[],
): Array<Map<string, Money>> {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const running = new Map(accounts.map((account) => [account.id, toMoney(account.openingBalance)]));
  const sorted = isSortedByDate(txns)
    ? txns
    : [...txns].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime());

  const out: Array<Map<string, Money>> = [];
  let cursor = 0;
  for (const cutoff of cutoffs) {
    const limit = cutoff.getTime();
    while (cursor < sorted.length && sorted[cursor].occurredAt.getTime() <= limit) {
      const txn = sorted[cursor];
      // A transaction only ever moves the accounts it names; apply it to each once.
      for (const id of new Set([txn.accountId, txn.fromAccountId, txn.toAccountId])) {
        if (!id) continue;
        const account = byId.get(id);
        if (!account) continue;
        running.set(id, applyTxnToBalance(account, running.get(id)!, txn));
      }
      cursor += 1;
    }
    out.push(new Map(running));
  }
  return out;
}

function isSortedByDate(txns: HistoryTxn[]) {
  for (let i = 1; i < txns.length; i += 1) {
    if (txns[i].occurredAt.getTime() < txns[i - 1].occurredAt.getTime()) return false;
  }
  return true;
}

/* ── Investments ──────────────────────────────────────────────────────────── */

export interface HistoryTrade {
  action: TradeAction;
  units: Decimal.Value | { toString(): string };
  amount: Decimal.Value | { toString(): string };
  occurredAt: Date;
}

export interface HistoryHolding {
  type: string;
  units: Decimal.Value | { toString(): string };
  trades: HistoryTrade[];
}

const ADDS = new Set<TradeAction>(["BUY", "SIP_BUY"]);
const REMOVES = new Set<TradeAction>(["SELL", "MATURITY"]);

function dec(value: Decimal.Value | { toString(): string }) {
  return new Decimal(value.toString());
}

/**
 * Share of today's position that was already held at `asOf`, worked backwards
 * from today's units so holdings imported without trade history keep their full
 * weight. Provident fund keeps one unit and grows by amount, so it is measured
 * by contributions instead.
 *
 * Returns { ratio } to scale today's value, or { units } when the holding is
 * fully sold today (no current position to scale).
 */
export function heldShareAt(holding: HistoryHolding, asOf: Date): { ratio: Decimal } | { units: Decimal } {
  const limit = asOf.getTime();
  const later = holding.trades.filter((trade) => trade.occurredAt.getTime() > limit);

  if (holding.type === "PROVIDENT_FUND") {
    const total = holding.trades
      .filter((trade) => ADDS.has(trade.action))
      .reduce((sum, trade) => sum.plus(dec(trade.amount)), new Decimal(0));
    if (total.lte(0)) return { ratio: new Decimal(1) };
    const after = later
      .filter((trade) => ADDS.has(trade.action))
      .reduce((sum, trade) => sum.plus(dec(trade.amount)), new Decimal(0));
    return { ratio: Decimal.max(0, total.minus(after)).div(total) };
  }

  let units = dec(holding.units);
  const today = units;
  for (const trade of later) {
    if (ADDS.has(trade.action)) units = units.minus(dec(trade.units));
    else if (REMOVES.has(trade.action)) units = units.plus(dec(trade.units));
  }
  units = Decimal.max(0, units);
  if (today.lte(0)) return { units };
  return { ratio: units.div(today) };
}

/** Day key (YYYY-MM-DD) of a portfolio snapshot, as stored (UTC midnight of the finance day). */
export function snapshotKey(snapshotDate: Date) {
  return snapshotDate.toISOString().slice(0, 10);
}

/**
 * Pick the recorded snapshot to anchor a past point on: the latest one on or
 * before the point's day and no older than `windowStartKey`.
 */
export function anchorSnapshot<T extends { snapshotDate: Date }>(
  snapshots: T[],
  dayKey: string,
  windowStartKey: string,
): T | null {
  let best: T | null = null;
  for (const snapshot of snapshots) {
    const key = snapshotKey(snapshot.snapshotDate);
    if (key > dayKey || key < windowStartKey) continue;
    if (!best || key > snapshotKey(best.snapshotDate)) best = snapshot;
  }
  return best;
}
