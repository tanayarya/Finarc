import { fetchStockPrice } from "@/lib/services/stock-price";
import { prisma } from "@/lib/prisma";
import { Decimal } from "decimal.js";
import { ZERO } from "@/lib/money";
import { calculateCharges, type ChargeRates, DEFAULT_CHARGE_RATES } from "@/lib/finance/trading-charges";
import { assertAvailableBalance } from "@/lib/services/funds";
import { financeDayKey, nextOccurrence, startOfFinanceDay } from "@/lib/finance/dates";
import type { Holding, InvestmentType, TradeAction } from "@prisma/client";

// ─── Charge settings from settings ─────────────────────────────────────

export interface ChargeSettings extends ChargeRates {
  enabled: boolean;
}

const DEFAULT_CHARGE_SETTINGS: ChargeSettings = {
  enabled: false,
  ...DEFAULT_CHARGE_RATES,
};

export async function getChargeSettings(): Promise<ChargeSettings> {
  const setting = await prisma.appSetting.findUnique({ where: { key: "tradingCharges" } });
  if (setting?.value) {
    try {
      const saved = JSON.parse(setting.value);
      return { ...DEFAULT_CHARGE_SETTINGS, enabled: saved.enabled ?? true, ...saved };
    } catch {
      return DEFAULT_CHARGE_SETTINGS;
    }
  }
  return DEFAULT_CHARGE_SETTINGS;
}

export async function getChargeRates(): Promise<ChargeRates> {
  const { enabled, ...rates } = await getChargeSettings();
  return rates;
}

export async function setChargeSettings(settings: Partial<ChargeSettings>) {
  const current = await getChargeSettings();
  const merged = { ...current, ...settings };
  await prisma.appSetting.upsert({
    where: { key: "tradingCharges" },
    update: { value: JSON.stringify(merged) },
    create: { key: "tradingCharges", value: JSON.stringify(merged) },
  });
  return merged;
}

export async function setChargeRates(rates: Partial<ChargeRates>) {
  return setChargeSettings(rates);
}

// ─── Buy stock/MF ──────────────────────────────────────────────────────

interface BuyInput {
  type: InvestmentType;
  symbol: string;
  name: string;
  units: number;
  pricePerUnit: number;
  occurredAt: Date;
  accountId: string;
  notes?: string;
  assetClass?: string;
  // For bonds/FD
  interestRate?: number;
  interestFreq?: "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY" | "ON_MATURITY";
  maturityDate?: Date;
  bondPayoutDay?: number | null;
  bondTdsRate?: number | null;
  // Whether to apply trading charges (stocks yes, MF/bonds/FD no)
  applyCharges?: boolean;
  // Skip creating a transaction (for migrating existing holdings)
  skipTransaction?: boolean;
  // Create/merge the holding shell without writing a buy trade.
  skipTrade?: boolean;
}

export async function buyInvestment(input: BuyInput) {
  const amount = round2(input.units * input.pricePerUnit);
  let charges = { total: 0, brokerage: 0, stt: 0, exchangeTxn: 0, sebi: 0, stampDuty: 0, gst: 0, dpCharges: 0 };

  if (input.applyCharges !== false && input.type === "STOCK") {
    const { enabled, ...rates } = await getChargeSettings();
    if (enabled) charges = calculateCharges("BUY", amount, rates);
  }

  const netAmount = round2(amount + charges.total);

  // Check everything before the first write so a refused purchase leaves nothing behind.
  if (input.type === "FIXED_DEPOSIT" && input.interestFreq === "ON_MATURITY" && !input.maturityDate) {
    throw new Error("Pick a maturity date");
  }
  // Recording a holding you already own (skipTransaction) takes no money, so it always goes through.
  if (!input.skipTransaction) await assertAvailableBalance(input.accountId, netAmount);

  const shouldMergeHolding = isFungibleHoldingInput(input);

  // Find or create holding. Fungible instruments such as stocks/MFs average into
  // the same holding; contract-style assets such as FD/RD/Bond/PF stay separate.
  let holding = shouldMergeHolding
    ? await prisma.holding.findFirst({
        where: {
          symbol: input.symbol,
          accountId: input.accountId,
          type: input.type,
          assetClass: input.assetClass ?? inferAssetClass(input),
          archived: false,
        },
      })
    : null;

  const ensureOnly = input.skipTransaction && input.skipTrade && amount === 0;
  if (holding) {
    if (ensureOnly) return { holding, trade: null, transaction: null, charges };
    // Update weighted average buy price and units
    const existingUnits = new Decimal(holding.units.toString());
    const existingAvg = new Decimal(holding.avgBuyPrice.toString());
    const newUnits = new Decimal(input.units);
    const newPrice = new Decimal(input.pricePerUnit);

    // For PF: units stay at 1, price accumulates (total balance)
    if (input.type === "PROVIDENT_FUND") {
      const existingValue = existingUnits.mul(existingAvg);
      const addedValue = newUnits.mul(newPrice);
      const newTotal = existingValue.plus(addedValue);
      holding = await prisma.holding.update({
        where: { id: holding.id },
        data: { avgBuyPrice: newTotal.toFixed(4), currentPrice: newTotal.toFixed(4), name: input.name },
      });
    } else {
      const totalUnits = existingUnits.plus(newUnits);
      const weightedAvg = existingUnits.mul(existingAvg).plus(newUnits.mul(newPrice)).div(totalUnits);
      holding = await prisma.holding.update({
        where: { id: holding.id },
        data: { units: totalUnits.toFixed(6), avgBuyPrice: weightedAvg.toFixed(4), name: input.name },
      });
    }
  } else {
    holding = await prisma.holding.create({
      data: {
        type: input.type,
        assetClass: input.assetClass ?? inferAssetClass(input),
        symbol: input.symbol,
        name: input.name,
        units: input.units.toFixed(6),
        avgBuyPrice: input.pricePerUnit.toFixed(4),
        accountId: input.accountId,
        interestRate: input.interestRate?.toFixed(4),
        interestFreq: input.interestFreq,
        maturityDate: input.maturityDate,
        principalAmount: input.type === "BOND" || input.type === "FIXED_DEPOSIT" ? amount.toFixed(2) : undefined,
        bondPayoutDay: input.type === "BOND" ? input.bondPayoutDay ?? null : null,
        bondTdsRate: input.type === "BOND" ? (input.bondTdsRate ?? 10).toFixed(4) : null,
        notes: input.notes,
      },
    });
  }

  if (isInterestBearingHolding(holding)) {
    const principal = Number(holding.units) * Number(holding.avgBuyPrice);
    holding = await prisma.holding.update({
      where: { id: holding.id },
      data: {
        interestRate: input.interestRate !== undefined ? input.interestRate.toFixed(4) : holding.interestRate,
        interestFreq: input.interestFreq ?? holding.interestFreq,
        maturityDate: input.maturityDate ?? holding.maturityDate,
        principalAmount: principal.toFixed(2),
        bondPayoutDay: holding.type === "BOND" ? input.bondPayoutDay ?? holding.bondPayoutDay : undefined,
        bondTdsRate: holding.type === "BOND"
          ? input.bondTdsRate !== undefined && input.bondTdsRate !== null
            ? input.bondTdsRate.toFixed(4)
            : holding.bondTdsRate ?? "10.0000"
          : undefined,
      },
    });
  }

  // Create transaction (money leaves the account) — skip for existing holdings migration
  let txn = null;
  if (!input.skipTransaction) {
    txn = await prisma.transaction.create({
      data: {
        type: "EXPENSE",
        amount: netAmount.toFixed(2),
        occurredAt: input.occurredAt,
        description: `Buy ${input.units} ${input.symbol} @ ${input.pricePerUnit}`,
        accountId: input.accountId,
      },
    });
  }

  const trade = input.skipTrade
    ? null
    : await prisma.trade.create({
        data: {
          holdingId: holding.id,
          action: "BUY",
          units: input.units.toFixed(6),
          price: input.pricePerUnit.toFixed(4),
          amount: amount.toFixed(2),
          charges: charges.total.toFixed(2),
          chargesJson: JSON.stringify(charges),
          netAmount: netAmount.toFixed(2),
          occurredAt: input.occurredAt,
          transactionId: txn?.id ?? null,
          notes: input.skipTransaction ? "Existing holding (no transaction)" : input.notes,
        },
      });

  await syncFixedIncomeInterestRule(holding.id, input.occurredAt);

  return { holding, trade, transaction: txn, charges };
}

async function syncFixedIncomeInterestRule(holdingId: string, fallbackStartDate: Date) {
  const holding = await prisma.holding.findUnique({ where: { id: holdingId } });
  if (!holding || !isInterestBearingHolding(holding)) return;
  if (holding.type === "BOND") {
    if (holding.sipRuleId) {
      await prisma.recurringRule.delete({ where: { id: holding.sipRuleId } }).catch(() => {});
      await prisma.holding.update({ where: { id: holding.id }, data: { sipRuleId: null } }).catch(() => {});
    }
    return;
  }
  if (!holding.interestRate || !holding.interestFreq || holding.interestFreq === "ON_MATURITY") return;

  const schedule = interestSchedule(holding.interestFreq);
  const principal = holding.principalAmount
    ? Number(holding.principalAmount)
    : Number(holding.units) * Number(holding.avgBuyPrice);
  const annualRate = Number(holding.interestRate);
  const payoutAmount = round2((principal * annualRate) / 100 / schedule.periodsPerYear);
  if (payoutAmount <= 0) return;

  const startDate = nextOccurrence(fallbackStartDate, schedule.frequency, schedule.interval);
  const name = `Interest: ${holding.name}`;
  const description = `Interest payout from ${holding.name}`;

  if (holding.sipRuleId) {
    await prisma.recurringRule.update({
      where: { id: holding.sipRuleId },
      data: {
        name,
        type: "INCOME",
        amount: payoutAmount.toFixed(2),
        frequency: schedule.frequency,
        interval: schedule.interval,
        description,
        accountId: holding.accountId,
        toAccountId: null,
        categoryId: null,
        endDate: holding.maturityDate ?? null,
      },
    }).catch(async () => {
      await createFixedIncomeInterestRule(holding, payoutAmount, startDate, schedule, name, description);
    });
    return;
  }

  await createFixedIncomeInterestRule(holding, payoutAmount, startDate, schedule, name, description);
}

export async function syncHoldingInterestRule(holdingId: string, fallbackStartDate = new Date()) {
  return syncFixedIncomeInterestRule(holdingId, fallbackStartDate);
}

async function createFixedIncomeInterestRule(
  holding: Holding,
  payoutAmount: number,
  startDate: Date,
  schedule: { frequency: "MONTHLY" | "YEARLY"; interval: number },
  name: string,
  description: string
) {
  const rule = await prisma.recurringRule.create({
    data: {
      name,
      type: "INCOME",
      amount: payoutAmount.toFixed(2),
      frequency: schedule.frequency,
      interval: schedule.interval,
      startDate,
      nextRunDate: startDate,
      endDate: holding.maturityDate ?? null,
      description,
      accountId: holding.accountId,
    },
  });

  await prisma.holding.update({
    where: { id: holding.id },
    data: { sipRuleId: rule.id },
  });
}

function isInterestBearingHolding(holding: Pick<Holding, "type" | "assetClass">) {
  return holding.type === "BOND" || holding.type === "FIXED_DEPOSIT" || holding.assetClass === "RECURRING_DEPOSIT";
}

function isFungibleHoldingInput(input: Pick<BuyInput, "type" | "assetClass">) {
  if (input.assetClass === "RECURRING_DEPOSIT") return false;
  return input.type === "STOCK" || input.type === "MUTUAL_FUND" || input.type === "COMMODITY";
}

type HoldingForValuation = Holding & {
  trades: Array<{ action: TradeAction; amount: Decimal; netAmount: Decimal; occurredAt: Date }>;
};

export function currentHoldingValue(
  holding: HoldingForValuation,
  fallbackValue: Decimal,
  asOf = new Date()
) {
  if (holding.type === "BOND") {
    const principal = holding.principalAmount
      ? new Decimal(holding.principalAmount.toString())
      : fallbackValue;
    return principal.plus(bondNetInterestToDate(holding, principal, asOf)).toDecimalPlaces(2);
  }

  if (!isInterestBearingHolding(holding)) return fallbackValue;
  if (holding.interestFreq !== "ON_MATURITY" || !holding.interestRate) return fallbackValue;

  const endDate = holding.maturityDate && holding.maturityDate < asOf
    ? holding.maturityDate
    : asOf;
  const rate = new Decimal(holding.interestRate.toString()).div(100);
  const buyLots = holding.trades.filter((t) => t.action === "BUY" || t.action === "SIP_BUY");

  if (holding.assetClass === "RECURRING_DEPOSIT" && buyLots.length > 0) {
    return buyLots.reduce((total, lot) => {
      const principal = new Decimal(lot.amount.toString());
      const days = daysBetween(lot.occurredAt, endDate);
      const interest = principal.mul(rate).mul(days).div(365);
      return total.plus(principal).plus(interest);
    }, new Decimal(0)).toDecimalPlaces(2);
  }

  const principal = holding.principalAmount
    ? new Decimal(holding.principalAmount.toString())
    : fallbackValue;
  const startDate = buyLots[0]?.occurredAt ?? holding.createdAt;
  const days = daysBetween(startDate, endDate);
  return principal.plus(principal.mul(rate).mul(days).div(365)).toDecimalPlaces(2);
}

export function bondNetInterestToDate(
  holding: HoldingForValuation,
  principal: Decimal,
  asOf = new Date()
) {
  if (holding.type !== "BOND" || !holding.interestRate) return ZERO;

  const buyLots = holding.trades.filter((t) => t.action === "BUY" || t.action === "SIP_BUY");
  const purchaseDate = buyLots[0]?.occurredAt ?? holding.createdAt;
  const endDate = holding.maturityDate && holding.maturityDate < asOf ? holding.maturityDate : asOf;
  const days = daysBetween(purchaseDate, endDate);
  const rate = new Decimal(holding.interestRate.toString());
  const tdsRate = holding.bondTdsRate ? new Decimal(holding.bondTdsRate.toString()) : new Decimal(10);
  const accruedGross = principal.mul(rate).mul(days).div(36500);
  const accruedNet = accruedGross.minus(accruedGross.mul(tdsRate).div(100));
  const recordedNet = holding.trades
    .filter((t) => t.action === "INTEREST" && t.occurredAt <= asOf)
    .reduce((total, t) => total.plus(t.netAmount.toString()), ZERO);

  return Decimal.max(accruedNet, recordedNet, ZERO).toDecimalPlaces(2);
}

function daysBetween(start: Date, end: Date) {
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
}

function interestSchedule(freq: NonNullable<BuyInput["interestFreq"]>): {
  frequency: "MONTHLY" | "YEARLY";
  interval: number;
  periodsPerYear: number;
} {
  switch (freq) {
    case "MONTHLY":
      return { frequency: "MONTHLY", interval: 1, periodsPerYear: 12 };
    case "QUARTERLY":
      return { frequency: "MONTHLY", interval: 3, periodsPerYear: 4 };
    case "HALF_YEARLY":
      return { frequency: "MONTHLY", interval: 6, periodsPerYear: 2 };
    case "YEARLY":
      return { frequency: "YEARLY", interval: 1, periodsPerYear: 1 };
    case "ON_MATURITY":
      return { frequency: "YEARLY", interval: 1, periodsPerYear: 1 };
  }
}

// ─── Sell stock/MF ─────────────────────────────────────────────────────

interface SellInput {
  holdingId: string;
  units: number;
  pricePerUnit: number;
  occurredAt: Date;
  notes?: string;
  applyCharges?: boolean;
}

export async function sellInvestment(input: SellInput) {
  const holding = await prisma.holding.findUnique({ where: { id: input.holdingId } });
  if (!holding) throw new Error("Holding not found");

  const currentUnits = new Decimal(holding.units.toString());
  if (currentUnits.lessThan(input.units)) throw new Error("Insufficient units to sell");

  const amount = round2(input.units * input.pricePerUnit);
  let charges = { total: 0, brokerage: 0, stt: 0, exchangeTxn: 0, sebi: 0, stampDuty: 0, gst: 0, dpCharges: 0 };

  if (input.applyCharges !== false && holding.type === "STOCK") {
    const { enabled, ...rates } = await getChargeSettings();
    if (enabled) charges = calculateCharges("SELL", amount, rates);
  }

  const netAmount = round2(amount - charges.total);
  const remainingUnits = currentUnits.minus(input.units);

  // Update holding
  await prisma.holding.update({
    where: { id: holding.id },
    data: {
      units: remainingUnits.toFixed(6),
      archived: remainingUnits.isZero(),
    },
  });

  if (remainingUnits.isZero() && holding.sipRuleId && isInterestBearingHolding(holding)) {
    await prisma.recurringRule.update({
      where: { id: holding.sipRuleId },
      data: { status: "ENDED" },
    }).catch(() => {});
  }

  // Create transaction (money comes back to account)
  const txn = await prisma.transaction.create({
    data: {
      type: "INCOME",
      amount: netAmount.toFixed(2),
      occurredAt: input.occurredAt,
      description: `Sell ${input.units} ${holding.symbol} @ ${input.pricePerUnit}`,
      accountId: holding.accountId,
    },
  });

  // Create trade record
  const trade = await prisma.trade.create({
    data: {
      holdingId: holding.id,
      action: "SELL",
      units: input.units.toFixed(6),
      price: input.pricePerUnit.toFixed(4),
      amount: amount.toFixed(2),
      charges: charges.total.toFixed(2),
      chargesJson: JSON.stringify(charges),
      netAmount: netAmount.toFixed(2),
      occurredAt: input.occurredAt,
      transactionId: txn.id,
      notes: input.notes,
    },
  });

  return { holding: await prisma.holding.findUnique({ where: { id: holding.id } }), trade, transaction: txn, charges };
}

// ─── Record dividend/interest ──────────────────────────────────────────

export async function recordDividendOrInterest(holdingId: string, amount: number, occurredAt: Date, notes?: string) {
  const holding = await prisma.holding.findUnique({ where: { id: holdingId } });
  if (!holding) throw new Error("Holding not found");

  const action: TradeAction = holding.type === "STOCK" || holding.type === "MUTUAL_FUND" ? "DIVIDEND" : "INTEREST";

  const txn = await prisma.transaction.create({
    data: {
      type: "INCOME",
      amount: amount.toFixed(2),
      occurredAt,
      description: `${action === "DIVIDEND" ? "Dividend" : "Interest"} from ${holding.name}`,
      accountId: holding.accountId,
    },
  });

  const trade = await prisma.trade.create({
    data: {
      holdingId,
      action,
      units: "0",
      price: "0",
      amount: amount.toFixed(2),
      charges: "0",
      netAmount: amount.toFixed(2),
      occurredAt,
      transactionId: txn.id,
      notes,
    },
  });

  return { trade, transaction: txn };
}

// ─── Portfolio summary ─────────────────────────────────────────────────

export async function getPortfolioSummary(options?: {
  captureSnapshot?: boolean;
  includeHistory?: boolean;
}) {
  // Each relation would be a further trip to the database, so read them side by side.
  const [holdings, trades, accounts, sipRules] = await Promise.all([
    prisma.holding.findMany({ where: { archived: false } }),
    prisma.trade.findMany({ where: { holding: { archived: false } }, orderBy: { occurredAt: "asc" } }),
    prisma.account.findMany({ select: { id: true, name: true } }),
    prisma.recurringRule.findMany({ where: { sipHoldings: { some: {} } }, select: { id: true, amount: true } }),
  ]);
  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const sipAmount = new Map(sipRules.map((r) => [r.id, Number(r.amount)]));
  const tradesOf = new Map<string, typeof trades>();
  for (const trade of trades) {
    const list = tradesOf.get(trade.holdingId);
    if (list) list.push(trade);
    else tradesOf.set(trade.holdingId, [trade]);
  }

  let totalInvested = ZERO;
  let totalCurrentValue = ZERO;

  const items = holdings.map((holding) => {
    const h = { ...holding, trades: tradesOf.get(holding.id) ?? [] };
    const units = new Decimal(h.units.toString());
    const avgPrice = new Decimal(h.avgBuyPrice.toString());
    const currentPrice = h.currentPrice ? new Decimal(h.currentPrice.toString()) : avgPrice;
    const invested = units.mul(avgPrice);
    const fallbackValue = units.mul(currentPrice);
    const bondIncomeEarned = h.type === "BOND"
      ? bondNetInterestToDate(
          h,
          h.principalAmount ? new Decimal(h.principalAmount.toString()) : fallbackValue
        )
      : ZERO;
    const currentValue = currentHoldingValue(h, fallbackValue);
    const incomeEarned = h.type === "BOND"
      ? bondIncomeEarned
      : h.trades
          .filter((t) => t.action === "INTEREST" || t.action === "DIVIDEND")
          .reduce((total, t) => total.plus(t.netAmount.toString()), new Decimal(0));
    const pnl = currentValue.minus(invested);
    const pnlPercent = invested.isZero() ? 0 : pnl.div(invested).mul(100).toNumber();

    totalInvested = totalInvested.plus(invested);
    totalCurrentValue = totalCurrentValue.plus(currentValue);

    return {
      id: h.id,
      type: h.type,
      assetClass: h.assetClass,
      symbol: h.symbol,
      name: h.name,
      units: units.toNumber(),
      avgBuyPrice: avgPrice.toNumber(),
      currentPrice: currentPrice.toNumber(),
      invested: invested.toNumber(),
      currentValue: currentValue.toNumber(),
      pnl: pnl.toNumber(),
      pnlPercent: round2(pnlPercent),
      incomeEarned: incomeEarned.toNumber(),
      lastPriceUpdate: h.lastPriceUpdate?.toISOString() ?? null,
      accountId: h.accountId,
      accountName: accountName.get(h.accountId) ?? "",
      interestRate: h.interestRate ? Number(h.interestRate) : null,
      interestFreq: h.interestFreq,
      maturityDate: h.maturityDate?.toISOString() ?? null,
      bondPayoutDay: h.bondPayoutDay,
      bondTdsRate: h.bondTdsRate ? Number(h.bondTdsRate) : null,
      recurringAmount: (h.sipRuleId && sipAmount.get(h.sipRuleId)) ?? null,
      purchaseDate: h.trades.find((t) => t.action === "BUY" || t.action === "SIP_BUY")?.occurredAt.toISOString() ?? h.createdAt.toISOString(),
      fixedIncomeLots: h.trades
        .filter((t) => t.action === "BUY" || t.action === "SIP_BUY")
        .map((t) => ({
          amount: Number(t.amount),
          occurredAt: t.occurredAt.toISOString(),
        })),
      tags: h.tags ?? [],
    };
  });

  const totalPnl = totalCurrentValue.minus(totalInvested);
  const totalPnlPercent = totalInvested.isZero() ? 0 : totalPnl.div(totalInvested).mul(100).toNumber();

  const summary = {
    totalInvested: totalInvested.toNumber(),
    totalCurrentValue: totalCurrentValue.toNumber(),
    totalPnl: totalPnl.toNumber(),
    totalPnlPercent: round2(totalPnlPercent),
    holdings: items,
  };

  if (options?.captureSnapshot !== false) {
    // Portfolio history is an enhancement. It must never make the core
    // holdings view unavailable while a deployment is awaiting its schema sync.
    await recordPortfolioSnapshot(summary).catch((error) => {
      console.error("Failed to record portfolio snapshot", error);
    });
  }

  const history = options?.includeHistory === false
    ? []
    : await getPortfolioHistory().catch((error) => {
        console.error("Failed to load portfolio history", error);
        return [];
      });

  return { ...summary, history };
}

type PortfolioSnapshotInput = Pick<Awaited<ReturnType<typeof getPortfolioSummary>>, "totalInvested" | "totalCurrentValue">;
type PortfolioHistoryPoint = { date: string; invested: number; currentValue: number };

const PORTFOLIO_HISTORY_SETTING = "portfolioHistory";

export async function recordPortfolioSnapshot(summary?: PortfolioSnapshotInput) {
  const current = summary ?? await getPortfolioSummary({ captureSnapshot: false, includeHistory: false });
  const snapshotDate = portfolioSnapshotDate(new Date());
  const point = {
    date: snapshotDate.toISOString(),
    invested: current.totalInvested,
    currentValue: current.totalCurrentValue,
  };

  try {
    await prisma.portfolioSnapshot.upsert({
      where: { snapshotDate },
      update: {
        invested: current.totalInvested.toFixed(2),
        currentValue: current.totalCurrentValue.toFixed(2),
      },
      create: {
        snapshotDate,
        invested: current.totalInvested.toFixed(2),
        currentValue: current.totalCurrentValue.toFixed(2),
      },
    });
  } catch {
    // Existing deployments can keep recording history before their new table
    // is synced. AppSetting is already present in every supported database.
    await savePortfolioHistoryFallback(point);
  }
}

async function getPortfolioHistory() {
  const fallback = getPortfolioHistoryFallback();
  // Awaited below; without this a failure meanwhile would count as unhandled.
  fallback.catch(() => {});
  let snapshotHistory: PortfolioHistoryPoint[] = [];
  try {
    const snapshots = await prisma.portfolioSnapshot.findMany({
      // The newest year; the list is put back in date order below.
      orderBy: { snapshotDate: "desc" },
      take: 366,
    });
    snapshotHistory = snapshots.map((snapshot) => ({
      date: snapshot.snapshotDate.toISOString(),
      invested: Number(snapshot.invested),
      currentValue: Number(snapshot.currentValue),
    }));
  } catch {
    // The fallback below keeps the graph available during a schema rollout.
  }

  const combined = new Map<string, PortfolioHistoryPoint>();
  for (const point of [...snapshotHistory, ...(await fallback)]) {
    combined.set(point.date.slice(0, 10), point);
  }

  return [...combined.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-366)
    .map((point) => ({
      dateKey: point.date.slice(0, 10),
      ...point,
      date: new Date(point.date).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      }),
    }));
}

async function savePortfolioHistoryFallback(point: PortfolioHistoryPoint) {
  const existing = await getPortfolioHistoryFallback();
  const next = [...existing.filter((item) => item.date.slice(0, 10) !== point.date.slice(0, 10)), point]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-366);
  await prisma.appSetting.upsert({
    where: { key: PORTFOLIO_HISTORY_SETTING },
    update: { value: JSON.stringify(next) },
    create: { key: PORTFOLIO_HISTORY_SETTING, value: JSON.stringify(next) },
  });
}

async function getPortfolioHistoryFallback(): Promise<PortfolioHistoryPoint[]> {
  const setting = await prisma.appSetting.findUnique({ where: { key: PORTFOLIO_HISTORY_SETTING } });
  if (!setting?.value) return [];
  try {
    const parsed = JSON.parse(setting.value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((point): point is PortfolioHistoryPoint =>
      typeof point?.date === "string" &&
      Number.isFinite(point?.invested) &&
      Number.isFinite(point?.currentValue)
    );
  } catch {
    return [];
  }
}

function portfolioSnapshotDate(date: Date) {
  return new Date(`${financeDayKey(date)}T00:00:00.000Z`);
}

// ─── Price refresh ─────────────────────────────────────────────────────

export async function refreshPrices() {
  const holdings = await prisma.holding.findMany({
    where: { archived: false, type: { in: ["STOCK", "MUTUAL_FUND", "COMMODITY"] } },
  });

  const results: Array<{ id: string; symbol: string; price: number | null; error?: string }> = [];

  // Cache gold/silver prices (one API call for all gold holdings, one for silver)
  let goldPrice: number | null = null;
  let silverPrice: number | null = null;
  const rates = new Map<string, number | null>();
  const hasGold = holdings.some((h) => h.assetClass === "GOLD");
  const hasSilver = holdings.some((h) => h.assetClass === "SILVER");
  if (hasGold) goldPrice = await fetchGoldPrice();
  if (hasSilver) silverPrice = await fetchSilverPrice();

  for (const h of holdings) {
    try {
      let price: number | null = null;
      if (h.type === "STOCK") {
        price = await fetchStockPrice(h.symbol, Number(h.avgBuyPrice), rates);
      } else if (h.type === "MUTUAL_FUND") {
        price = await fetchMFNav(h.symbol);
      } else if (h.type === "COMMODITY") {
        price = h.assetClass === "GOLD" ? goldPrice : h.assetClass === "SILVER" ? silverPrice : null;
      }
      if (price !== null) {
        await prisma.holding.update({
          where: { id: h.id },
          data: { currentPrice: price.toFixed(4), lastPriceUpdate: new Date() },
        });
      }
      results.push({ id: h.id, symbol: h.symbol, price });
    } catch (e) {
      results.push({ id: h.id, symbol: h.symbol, price: null, error: (e as Error).message });
    }
  }

  await recordPortfolioSnapshot();
  return results;
}

async function fetchMFNav(schemeCode: string): Promise<number | null> {
  try {
    const res = await fetch(`https://api.mfapi.in/mf/${schemeCode}/latest`);
    if (!res.ok) return null;
    const data = await res.json();
    const nav = data?.data?.[0]?.nav;
    return nav ? parseFloat(nav) : null;
  } catch {
    return null;
  }
}

export async function fetchMFNavForDate(
  schemeCode: string,
  targetDate: Date
): Promise<{ nav: number; navDate: Date } | null> {
  const target = startOfFinanceDay(targetDate);
  const officialNav = await fetchAmfiHistoricalNav(schemeCode, target);
  if (officialNav) return officialNav;

  // MFAPI remains a useful fallback when AMFI's historical endpoint is
  // temporarily unavailable. Its full-history feed lets us still choose the
  // first available NAV on or after the scheduled SIP date.
  try {
    const res = await fetchMFApi(`https://api.mfapi.in/mf/${schemeCode}`);
    if (!res.ok) return null;
    const data = await res.json();
    const rows = Array.isArray(data?.data) ? data.data : [];
    let best: { nav: number; navDate: Date } | null = null;
    for (const row of rows) {
      const navDate = parseMfApiDate(row?.date);
      const nav = row?.nav ? parseFloat(row.nav) : null;
      if (!nav || !navDate || navDate < target) continue;
      if (!best || navDate < best.navDate) best = { nav, navDate };
    }
    return best;
  } catch {
    return null;
  }
}

function parseMfApiDate(value: unknown) {
  if (typeof value !== "string") return null;
  const [dd, mm, yyyy] = value.split("-").map(Number);
  if (!dd || !mm || !yyyy) return null;
  return startOfFinanceDay(new Date(Date.UTC(yyyy, mm - 1, dd)));
}

const AMFI_CACHE_TTL_MS = 10 * 60 * 1000;
const AMFI_TIME_ZONE_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const AMFI_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const amfiHistoryCache = new Map<string, { expiresAt: number; values: Map<string, { nav: number; navDate: Date }> }>();
const amfiHistoryLoads = new Map<string, Promise<Map<string, { nav: number; navDate: Date }>>>();

async function fetchAmfiHistoricalNav(schemeCode: string, targetDate: Date) {
  const today = startOfFinanceDay(new Date());
  if (targetDate > today) return null;

  const cacheKey = `${financeDateForAmfi(targetDate)}:${financeDateForAmfi(today)}`;
  const cached = amfiHistoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.values.get(schemeCode) ?? null;

  let load = amfiHistoryLoads.get(cacheKey);
  if (!load) {
    load = loadAmfiHistoricalNavs(targetDate, today);
    amfiHistoryLoads.set(cacheKey, load);
  }

  try {
    const values = await load;
    amfiHistoryCache.set(cacheKey, { values, expiresAt: Date.now() + AMFI_CACHE_TTL_MS });
    return values.get(schemeCode) ?? null;
  } catch {
    return null;
  } finally {
    amfiHistoryLoads.delete(cacheKey);
  }
}

async function loadAmfiHistoricalNavs(from: Date, to: Date) {
  const params = new URLSearchParams({
    frmdt: financeDateForAmfi(from),
    todt: financeDateForAmfi(to),
  });
  const response = await fetchMFApi(`https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx?${params}`);
  if (!response.ok) throw new Error("AMFI NAV history is unavailable");

  const values = new Map<string, { nav: number; navDate: Date }>();
  const text = await response.text();
  for (const line of text.split(/\r?\n/)) {
    const [schemeCode, , , , , , navValue, dateValue] = line.split(";");
    if (!schemeCode || !navValue || !dateValue) continue;
    const nav = Number(navValue);
    const navDate = parseAmfiDate(dateValue);
    if (!Number.isFinite(nav) || !navDate || navDate < from || navDate > to) continue;
    const existing = values.get(schemeCode);
    if (!existing || navDate < existing.navDate) values.set(schemeCode, { nav, navDate });
  }
  return values;
}

function parseAmfiDate(value: string) {
  const [day, monthName, year] = value.trim().split("-");
  const month = AMFI_MONTHS.indexOf(monthName);
  if (!day || month < 0 || !year) return null;
  return startOfFinanceDay(new Date(Date.UTC(Number(year), month, Number(day))));
}

function financeDateForAmfi(date: Date) {
  const shifted = new Date(date.getTime() + AMFI_TIME_ZONE_OFFSET_MS);
  return `${String(shifted.getUTCDate()).padStart(2, "0")}-${AMFI_MONTHS[shifted.getUTCMonth()]}-${shifted.getUTCFullYear()}`;
}

async function fetchMFApi(url: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4_000);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function inferAssetClass(input: BuyInput): string {
  if (input.type === "MUTUAL_FUND") return "MUTUAL_FUND";
  if (input.type === "BOND") return "BOND";
  if (input.type === "FIXED_DEPOSIT") return "FIXED_DEPOSIT";
  if (input.type === "PROVIDENT_FUND") return "PROVIDENT_FUND";
  if (input.type === "COMMODITY") {
    if (input.symbol.toLowerCase().includes("silver") || input.symbol.toLowerCase().includes("xag"))
      return "SILVER";
    return "GOLD";
  }
  // STOCK: detect US vs India vs ETF
  if (input.symbol.endsWith(".NS") || input.symbol.endsWith(".BO")) {
    if (input.symbol.includes("BEES") || input.symbol.includes("ETF"))
      return "ETF";
    return "STOCKS_INDIA";
  }
  // No suffix = likely US stock
  if (!input.symbol.includes(".")) return "STOCKS_US";
  return "STOCKS_INDIA";
}

async function fetchGoldPrice(): Promise<number | null> {
  try {
    const res = await fetch("https://api.gold-api.com/price/XAU/INR");
    if (!res.ok) return null;
    const data = await res.json();
    // API returns price per troy ounce in INR, convert to per gram
    return data?.price ? Math.round((data.price / 31.1035) * 100) / 100 : null;
  } catch {
    return null;
  }
}

async function fetchSilverPrice(): Promise<number | null> {
  try {
    const res = await fetch("https://api.gold-api.com/price/XAG/INR");
    if (!res.ok) return null;
    const data = await res.json();
    // API returns price per troy ounce in INR, convert to per gram
    return data?.price ? Math.round((data.price / 31.1035) * 100) / 100 : null;
  } catch {
    return null;
  }
}
