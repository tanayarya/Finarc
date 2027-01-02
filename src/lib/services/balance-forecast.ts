import { addDays, subDays } from "date-fns";
import { Decimal } from "decimal.js";

import { eachFinanceDay, endOfFinanceDay, financeDayKey } from "@/lib/finance/dates";
import { readDueLinks } from "@/lib/finance/due-links";
import { balancesAtCutoffs } from "@/lib/finance/history";
import { usualSpending } from "@/lib/finance/usual-spending";
import { balanceFrom, ledgerSums } from "@/lib/finance/balances";
import { collectCommitments, USUAL_LOOKBACK_DAYS } from "@/lib/services/commitment-forecast";
import { ZERO } from "@/lib/money";
import { prisma } from "@/lib/prisma";

const HISTORY_DAYS = 45;

export interface BalanceForecast {
  /** Cash in savings and cash accounts at the end of each recent day; the last one is today. */
  history: Array<{ date: string; balance: number }>;
  /**
   * Each coming day. `planned` moves only with what is scheduled; `expected`
   * also takes off usual everyday spending and later card bills.
   */
  days: Array<{ date: string; planned: number; expected: number }>;
  events: Array<{ date: string; name: string; amount: number; kind: "recurring" | "card" | "due"; usual?: boolean }>;
  /** Usual unscheduled spending from cash in 30 days. */
  everydayMonthly: number;
  accountCount: number;
}

/** Read-only: recent cash balance and where it is heading over the next 90 days. */
export async function getBalanceForecast(): Promise<BalanceForecast> {
  const now = new Date();
  // Far enough back for the history drawn and the usual spending; older rows arrive as sums.
  const recent = subDays(now, USUAL_LOOKBACK_DAYS);
  const [commitments, before, txns, firstRow, dueLinks] = await Promise.all([
    collectCommitments(),
    ledgerSums({ occurredAt: { lt: recent } }),
    prisma.transaction.findMany({
      where: { occurredAt: { gte: recent, lte: endOfFinanceDay(now) } },
      select: {
        id: true,
        type: true,
        amount: true,
        accountId: true,
        fromAccountId: true,
        toAccountId: true,
        occurredAt: true,
        recurringRuleId: true,
        trade: { select: { id: true } },
      },
      orderBy: { occurredAt: "asc" },
    }),
    prisma.transaction.findFirst({
      where: { occurredAt: { lte: endOfFinanceDay(now) } },
      orderBy: { occurredAt: "asc" },
      select: { occurredAt: true },
    }),
    readDueLinks(),
  ]);
  const { today, horizonDays, liquidBalances, liquidBalance, creditAccounts, events } = commitments;
  const liquidIds = new Set(liquidBalances.map(({ account }) => account.id));

  /* The last few weeks, as they happened. */
  const pastDays = eachFinanceDay(subDays(today, HISTORY_DAYS), today);
  const accounts = liquidBalances.map(({ account }) => ({ ...account, openingBalance: balanceFrom(account, before) }));
  const balances = balancesAtCutoffs(accounts, txns, pastDays.map(endOfFinanceDay));
  const firstTxn = firstRow?.occurredAt ?? null;
  const history = pastDays
    .map((day, i) => ({
      date: financeDayKey(day),
      balance: [...balances[i].values()]
        .reduce((total, balance) => total.plus(Decimal.max(balance, ZERO)), ZERO)
        .toDecimalPlaces(2)
        .toNumber(),
    }))
    .filter((point) => firstTxn !== null && point.date >= financeDayKey(firstTxn));
  const todayKey = financeDayKey(today);
  // Pinned to the same figure the runway card shows.
  const start = liquidBalance.toNumber();
  if (history.length > 0) history[history.length - 1].balance = start;
  else history.push({ date: todayKey, balance: start });

  const { everydayMonthly, laterBills } = usualSpending({
    rows: txns,
    dueLinks,
    liquidIds,
    cards: creditAccounts,
    firstTxn,
    today,
    horizonDays,
    now,
  });
  const everydayPerDay = everydayMonthly / 30;

  const known = events.map((event) => ({
    date: financeDayKey(new Date(event.date)),
    name: event.name,
    amount: event.delta.toNumber(),
    kind: event.kind,
  }));

  const horizon = eachFinanceDay(today, addDays(today, horizonDays - 1));
  let planned = start;
  let extra = 0;
  const days = horizon.map((day, i) => {
    const date = financeDayKey(day);
    for (const event of known) if (event.date === date) planned += event.amount;
    // Today's everyday spending has mostly happened already.
    if (i > 0) extra += everydayPerDay;
    for (const bill of laterBills) if (bill.date === date) extra -= bill.amount;
    return { date, planned: round(planned), expected: round(planned - extra) };
  });

  return {
    history,
    days,
    events: [...known, ...laterBills].sort((a, b) => a.date.localeCompare(b.date)),
    everydayMonthly: round(everydayMonthly),
    accountCount: liquidBalances.length,
  };
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
