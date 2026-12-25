import { prisma } from "@/lib/prisma";
import { Decimal } from "decimal.js";
import {
  addDays,
  addYears,
  eachDayOfInterval,
  eachMonthOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMonths,
} from "date-fns";
import { ZERO } from "@/lib/money";
import { isAsset } from "@/lib/finance/balances";
import { financeDayKey } from "@/lib/finance/dates";
import { anchorSnapshot, balancesAtCutoffs, heldShareAt, snapshotKey } from "@/lib/finance/history";
import { currentHoldingValue } from "@/lib/services/investments";

export type HistoryKind = "WEEK" | "MONTH" | "YEAR";

/** Month-end cut-offs for the last 12 months: a year ago up to today. */
export function rollingYear(now = new Date()) {
  const points = eachMonthOfInterval({ start: startOfMonth(subMonths(now, 12)), end: startOfMonth(now) });
  const today = endOfDay(now);
  return { points, cutoffs: points.map((point) => (endOfMonth(point) < today ? endOfMonth(point) : today)) };
}

const INVESTMENT_FILTERS = ["STOCKS", "MF", "BONDS", "FD", "PF", "GOLD"];

/** How a point's investment value was arrived at. */
export type InvestmentSource = "live" | "snapshot" | "estimate";

/* ── Net worth ────────────────────────────────────────────────────────────── */

export async function buildNetWorthHistory(kind: string, filter: string, now = new Date()) {
  // "ROLLING" is the last 12 months; the other kinds follow the calendar.
  const rolling = kind === "ROLLING" ? rollingYear(now) : null;
  const monthly = kind === "YEAR" || rolling !== null;
  let points: Date[];
  if (rolling) {
    points = rolling.points;
  } else if (kind === "WEEK") {
    const from = startOfWeek(now, { weekStartsOn: 1 });
    points = eachDayOfInterval({ start: from, end: endOfWeek(now, { weekStartsOn: 1 }) });
  } else if (kind === "MONTH") {
    points = eachDayOfInterval({ start: startOfMonth(now), end: endOfMonth(now) });
  } else {
    const from = startOfYear(now);
    points = eachMonthOfInterval({ start: from, end: addYears(from, 1) });
  }
  const cutoffs = rolling?.cutoffs ?? points.map((point) => (monthly ? endOfMonth(point) : endOfDay(point)));

  const wantsInvestments = filter === "ALL" || filter === "INVESTMENTS" || INVESTMENT_FILTERS.includes(filter);
  const wholePortfolio = filter === "ALL" || filter === "INVESTMENTS";

  const [accounts, txns, holdings, snapshots] = await Promise.all([
    prisma.account.findMany({ where: { archived: false } }),
    prisma.transaction.findMany({
      where: { occurredAt: { lte: cutoffs[cutoffs.length - 1] } },
      select: { type: true, amount: true, accountId: true, fromAccountId: true, toAccountId: true, occurredAt: true },
      orderBy: { occurredAt: "asc" },
    }),
    wantsInvestments
      ? prisma.holding.findMany({ where: { archived: false }, include: { trades: { orderBy: { occurredAt: "asc" } } } })
      : Promise.resolve([]),
    wholePortfolio
      ? prisma.portfolioSnapshot.findMany({ orderBy: { snapshotDate: "asc" } }).catch(() => [])
      : Promise.resolve([]),
  ]);

  const balances = balancesAtCutoffs(accounts, txns, cutoffs);
  const todayStart = startOfDay(now);

  const included = holdings.filter((h) => {
    if (filter === "STOCKS") return h.type === "STOCK";
    if (filter === "MF") return h.type === "MUTUAL_FUND";
    if (filter === "BONDS") return h.type === "BOND";
    if (filter === "FD") return h.type === "FIXED_DEPOSIT";
    if (filter === "PF") return h.type === "PROVIDENT_FUND";
    if (filter === "GOLD") return h.assetClass === "GOLD";
    return true;
  });

  /** Positions held at `asOf`, valued at the latest known price (interest accrued to `asOf`). */
  const reconstructed = (asOf: Date) => {
    let total = new Decimal(0);
    for (const h of included) {
      const units = new Decimal(h.units.toString());
      const price = h.currentPrice ? new Decimal(h.currentPrice.toString()) : new Decimal(h.avgBuyPrice.toString());
      const share = heldShareAt(h, asOf);
      if ("ratio" in share) {
        if (share.ratio.lte(0)) continue;
        total = total.plus(currentHoldingValue(h, units.mul(price), asOf).mul(share.ratio));
      } else {
        total = total.plus(share.units.mul(price));
      }
    }
    return total;
  };

  return points.map((point, index) => {
    const asOf = cutoffs[index];
    let assets = ZERO;
    let liabilities = ZERO;
    for (const account of accounts) {
      const bal = balances[index].get(account.id) ?? ZERO;
      if (isAsset(account.type)) assets = assets.plus(bal);
      else liabilities = liabilities.plus(bal);
    }

    let investmentValue = 0;
    let investmentsSource: InvestmentSource = "live";
    if (wantsInvestments) {
      const past = asOf < todayStart;
      let value = reconstructed(asOf);
      if (past) {
        investmentsSource = "estimate";
        // Anchor on the market value actually recorded that day (or shortly before),
        // then add any buys or sells made between that snapshot and this point.
        if (wholePortfolio) {
          const dayKey = financeDayKey(asOf);
          const windowStart = financeDayKey(monthly ? startOfMonth(point) : addDays(asOf, -7));
          const snap = anchorSnapshot(snapshots, dayKey, windowStart);
          if (snap) {
            const snapEnd = new Date(`${snapshotKey(snap.snapshotDate)}T23:59:59.999+05:30`);
            value = new Decimal(snap.currentValue.toString()).plus(value.minus(reconstructed(snapEnd)));
            investmentsSource = "snapshot";
          }
        }
      }
      investmentValue = value.toDecimalPlaces(2).toNumber();
    }

    const assetsNum = assets.toNumber();
    const liabNum = liabilities.toNumber();
    let value: number;
    if (filter === "ASSETS") value = assetsNum;
    else if (filter === "LIABILITIES") value = liabNum;
    else if (filter === "INVESTMENTS" || INVESTMENT_FILTERS.includes(filter)) value = investmentValue;
    else value = assetsNum + investmentValue - liabNum;

    return {
      date: format(point, monthly ? "MMM yy" : "MMM d"),
      dateRaw: point.toISOString(),
      assets: assetsNum,
      liabilities: liabNum,
      investments: investmentValue,
      netWorth: assetsNum + investmentValue - liabNum,
      filtered: Math.round(value * 100) / 100,
      ...(wantsInvestments ? { investmentsSource } : {}),
    };
  });
}

/* ── Account balances ─────────────────────────────────────────────────────── */

export async function buildAccountHistory(kind: string, accountId: string | null, now = new Date()) {
  let from: Date;
  let to: Date;
  let points: Date[];
  if (kind === "WEEK") {
    from = startOfWeek(now, { weekStartsOn: 1 });
    to = endOfWeek(now, { weekStartsOn: 1 });
    points = eachDayOfInterval({ start: from, end: to });
  } else if (kind === "YEAR") {
    from = startOfYear(now);
    to = endOfYear(now);
    points = eachMonthOfInterval({ start: from, end: to });
  } else {
    from = startOfMonth(now);
    to = endOfMonth(now);
    points = eachDayOfInterval({ start: from, end: to });
  }

  const accounts = accountId
    ? await prisma.account.findMany({ where: { id: accountId } })
    : await prisma.account.findMany({ where: { archived: false, type: { in: ["SAVINGS", "CASH"] } } });
  const ids = accounts.map((a) => a.id);

  const txns = await prisma.transaction.findMany({
    where: {
      occurredAt: { lte: to },
      OR: [{ accountId: { in: ids } }, { fromAccountId: { in: ids } }, { toAccountId: { in: ids } }],
    },
    select: { type: true, amount: true, accountId: true, fromAccountId: true, toAccountId: true, occurredAt: true },
    orderBy: { occurredAt: "asc" },
  });

  // Each point is the balance at the end of its day, or the end of its month in the
  // year view (this used to read the 1st of each month, a month behind its label).
  const cutoffs = points.map((point) => (kind === "YEAR" ? endOfMonth(point) : endOfDay(point)));
  const balances = balancesAtCutoffs(accounts, txns, cutoffs);

  const series = points.map((point, index) => {
    let totalBalance = 0;
    const accountBalances: Record<string, number> = {};
    for (const account of accounts) {
      const balNum = (balances[index].get(account.id) ?? ZERO).toNumber();
      totalBalance += balNum;
      accountBalances[account.name] = balNum;
    }
    return {
      date: format(point, kind === "YEAR" ? "MMM yy" : "MMM d"),
      dateRaw: point.toISOString(),
      total: Math.round(totalBalance * 100) / 100,
      ...accountBalances,
    };
  });

  return { series, accounts: accounts.map((a) => ({ id: a.id, name: a.name, type: a.type })) };
}
