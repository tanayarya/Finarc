import type { TradeAction } from "@prisma/client";

import { ledgerBetween } from "@/lib/finance/balances";
import type { DateRange } from "@/lib/finance/dates";
import { balancesAtCutoffs } from "@/lib/finance/history";
import { buildNetWorthHistory, customPoints, rollingYear } from "@/lib/finance/history-reports";
import { prisma } from "@/lib/prisma";

export interface DriverPoint {
  date: string;
  dateRaw: string;
  netWorth: number;
  /** Running totals since the first point. They add up to the change in net worth, less `broughtIn`. */
  saved: number;
  market: number;
  loans: number;
}

export interface WealthDrivers {
  points: DriverPoint[];
  /** Holdings recorded as already owned: they lift net worth without being earned in this time. */
  broughtIn: number;
  /** Interest and dividends paid out, already part of `market`. */
  payouts: number;
}

export interface DriverTrade {
  action: TradeAction;
  amount: number;
  netAmount: number;
  occurredAt: Date;
  /** Recorded without money leaving an account. */
  unpaid: boolean;
  /** Regular provident-fund top-ups come from salary, so they count as saved even when unpaid. */
  topUp: boolean;
}

export interface DriverInput {
  date: string;
  dateRaw: string;
  cutoff: Date;
  netWorth: number;
  investments: number;
  loanBalance: number;
}

/**
 * Splits the change in net worth into three causes. Money moved into investments
 * is not a gain, so the market's share is the change in value after taking off
 * what was put in; loans count what they shrank by; the rest is what was kept
 * out of income.
 */
export function splitDrivers(inputs: DriverInput[], trades: DriverTrade[]): WealthDrivers {
  const first = inputs[0];
  if (!first) return { points: [], broughtIn: 0, payouts: 0 };

  const flows = (until: Date) => {
    const totals = { invested: 0, broughtIn: 0, payouts: 0 };
    for (const t of trades) {
      if (t.occurredAt <= first.cutoff || t.occurredAt > until) continue;
      if (t.action === "BUY" || t.action === "SIP_BUY") {
        const put = t.unpaid ? t.amount : t.netAmount;
        totals.invested += put;
        if (t.unpaid && !t.topUp) totals.broughtIn += put;
      } else {
        totals.invested -= t.netAmount;
        if (t.action === "INTEREST" || t.action === "DIVIDEND") totals.payouts += t.netAmount;
      }
    }
    return totals;
  };

  let last = { invested: 0, broughtIn: 0, payouts: 0 };
  const points = inputs.map((p) => {
    last = flows(p.cutoff);
    const market = p.investments - first.investments - last.invested;
    const loans = first.loanBalance - p.loanBalance;
    const saved = p.netWorth - first.netWorth - market - loans - last.broughtIn;
    return {
      date: p.date,
      dateRaw: p.dateRaw,
      netWorth: p.netWorth,
      saved: round(saved),
      market: round(market),
      loans: round(loans),
    };
  });
  return { points, broughtIn: round(last.broughtIn), payouts: round(last.payouts) };
}

/** Read-only: what moved net worth over the last 12 months, or over `custom`. */
export async function buildWealthDrivers(
  now = new Date(),
  custom?: Pick<DateRange, "from" | "to">,
): Promise<WealthDrivers> {
  const cutoffs = custom ? customPoints(custom, now).map((p) => p.cutoff) : rollingYear(now).cutoffs;
  const loan = { type: "LOAN", archived: false } as const;
  const [history, loans, trades, firstTxn, loanLedger] = await Promise.all([
    buildNetWorthHistory("ROLLING", "ALL", now, custom),
    prisma.account.findMany({ where: loan }),
    prisma.trade.findMany({
      select: {
        action: true,
        amount: true,
        netAmount: true,
        occurredAt: true,
        transactionId: true,
        holdingId: true,
        holding: { select: { type: true } },
      },
      orderBy: { occurredAt: "asc" },
    }),
    prisma.transaction.findFirst({ orderBy: { occurredAt: "asc" }, select: { occurredAt: true } }),
    ledgerBetween(cutoffs[0], cutoffs[cutoffs.length - 1], {
      OR: [{ account: loan }, { fromAccount: loan }, { toAccount: loan }],
    }),
  ]);
  const loanBalances = balancesAtCutoffs(loans.map(loanLedger.startingAt), loanLedger.txns, cutoffs).map((map) =>
    [...map.values()].reduce((sum, balance) => sum + balance.toNumber(), 0),
  );

  const inputs = history.map((point, i) => ({
    date: point.date,
    dateRaw: point.dateRaw,
    cutoff: cutoffs[i],
    netWorth: point.netWorth,
    investments: point.investments,
    loanBalance: loanBalances[i],
    guessed: point.investmentsSource === "estimate" && point.investments > 0,
  }));
  // An estimated past value hides the market's moves, then shows them all at once
  // where real records begin. So the split starts where values were recorded, and
  // not before the first transaction either.
  let from = inputs.reduce((at, p, i) => (p.guessed ? i + 1 : at), 0);
  if (firstTxn) from = Math.max(from, inputs.findIndex((p) => p.cutoff >= firstTxn.occurredAt));
  const usable = firstTxn ? inputs.slice(from) : [];

  const seen = new Set<string>();
  return splitDrivers(
    usable,
    trades.map((t) => {
      const firstOfHolding = !seen.has(t.holdingId);
      seen.add(t.holdingId);
      return {
        action: t.action,
        amount: Number(t.amount),
        netAmount: Number(t.netAmount),
        occurredAt: t.occurredAt,
        unpaid: t.transactionId === null,
        topUp: t.holding.type === "PROVIDENT_FUND" && !firstOfHolding,
      };
    }),
  );
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
