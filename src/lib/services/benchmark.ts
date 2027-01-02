import { unstable_cache } from "next/cache";

import { benchmarkFor, closeOn, compareWithIndex, type IndexClose, type IndexComparison } from "@/lib/finance/benchmarks";
import { financeDayKey } from "@/lib/finance/dates";
import { getAppSettings } from "@/lib/services/settings";
import { prisma } from "@/lib/prisma";

export interface BenchmarkReport {
  index: string;
  items: IndexComparison[];
  /** Holdings that couldn't be compared fairly. */
  skipped: number;
}

/** Priced by the market, so an index is a fair yardstick. Deposits, bonds and provident fund are not. */
const MARKET_TYPES = ["STOCK", "MUTUAL_FUND", "COMMODITY"] as const;

interface PriceSeries {
  currency: string;
  closes: IndexClose[];
}

/** Daily closes from mid-December before `year`, kept for six hours. A failed fetch throws, so it is never kept. */
const yahooSeries = unstable_cache(
  async (symbol: string, year: number): Promise<PriceSeries> => {
    const { default: YahooFinance } = await import("yahoo-finance2");
    const yahooFinance = new (YahooFinance as any)();
    const chart = await yahooFinance.chart(symbol, { period1: `${year - 1}-12-15`, interval: "1d" });
    const closes = (chart?.quotes ?? [])
      .filter((q: { close: number | null }) => typeof q.close === "number" && q.close > 0)
      .map((q: { date: Date; close: number }) => [new Date(q.date).toISOString().slice(0, 10), q.close]) as IndexClose[];
    if (closes.length === 0) throw new Error(`No price history for ${symbol}`);
    return { currency: chart?.meta?.currency ?? "", closes };
  },
  ["market-closes"],
  { revalidate: 6 * 60 * 60 },
);

const fundSeries = unstable_cache(
  async (schemeCode: string, year: number): Promise<PriceSeries> => {
    const res = await fetch(`https://api.mfapi.in/mf/${encodeURIComponent(schemeCode)}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`No NAV history for ${schemeCode}`);
    const rows = ((await res.json())?.data ?? []) as Array<{ date: string; nav: string }>;
    const closes = rows
      .map((row): IndexClose => [row.date.split("-").reverse().join("-"), Number(row.nav)])
      .filter(([day, nav]) => day >= `${year - 1}-12-15` && nav > 0)
      .sort((a, b) => a[0].localeCompare(b[0]));
    if (closes.length === 0) throw new Error(`No NAV history for ${schemeCode}`);
    return { currency: "", closes };
  },
  ["fund-navs"],
  { revalidate: 6 * 60 * 60 },
);

/** Longest the page waits for outside price services before doing without the comparison. */
const PATIENCE_MS = 10_000;

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`No answer within ${ms / 1000} seconds`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const growthSince = (series: PriceSeries, day: string) =>
  series.closes[series.closes.length - 1][1] / closeOn(series.closes, day)!;

/**
 * Read-only. Null when the app currency has no index, nothing held is priced by
 * the market, or the index can't be reached; the card stays away in each case.
 */
export async function getBenchmarkReport(): Promise<BenchmarkReport | null> {
  const { currency } = await getAppSettings();
  const benchmark = benchmarkFor(currency);
  if (!benchmark) return null;

  const holdings = await prisma.holding.findMany({
    where: { archived: false, type: { in: [...MARKET_TYPES] }, currentPrice: { not: null } },
    include: { trades: { where: { action: { in: ["BUY", "SIP_BUY"] } }, orderBy: { occurredAt: "asc" } } },
  });
  const firstDay = holdings.flatMap((h) => h.trades.map((t) => financeDayKey(t.occurredAt))).sort()[0];
  if (!firstDay) return null;
  const year = Number(firstDay.slice(0, 4));

  /** How much the holding's own market price has grown since `day`, in the app currency. */
  const marketGrowth = async (holding: (typeof holdings)[number], day: string) => {
    if (holding.type === "MUTUAL_FUND") return growthSince(await fundSeries(holding.symbol, year), day);
    const symbol =
      holding.type === "STOCK" ? holding.symbol : holding.assetClass === "SILVER" ? "SI=F" : "GC=F";
    const series = await yahooSeries(symbol, year);
    const quoted = series.currency === "GBp" ? "GBP" : series.currency;
    if (!quoted || quoted === currency) return growthSince(series, day);
    return growthSince(series, day) * growthSince(await yahooSeries(`${quoted}${currency}=X`, year), day);
  };

  /**
   * A holding recorded as already owned keeps its old cost but a newer date, so
   * its earlier gains would pass for beating the index. Those buys count from
   * their market price on the recorded day instead.
   */
  const comparable = async (h: (typeof holdings)[number]) => {
    const price = Number(h.currentPrice);
    const held = Number(h.units);
    const base = { id: h.id, name: h.name, assetClass: h.assetClass, value: held * price };
    const buys = await Promise.all(
      h.trades.map(async (t) => {
        const day = financeDayKey(t.occurredAt);
        if (t.transactionId) return { day, amount: Number(t.amount) };
        return { day, amount: (Number(t.units) * price) / (await marketGrowth(h, day)) };
      }),
    );
    if (h.trades.every((t) => t.transactionId)) return { ...base, invested: held * Number(h.avgBuyPrice), buys };
    const bought = h.trades.reduce((sum, t) => sum + Number(t.units), 0);
    const put = buys.reduce((sum, b) => sum + b.amount, 0);
    return { ...base, invested: bought > 0 ? (put * held) / bought : 0, buys };
  };

  try {
    const [index, ready] = await within(
      PATIENCE_MS,
      Promise.all([
        yahooSeries(benchmark.symbol, year),
        Promise.all(holdings.map((h) => comparable(h).catch(() => null))),
      ]),
    );
    const items = compareWithIndex(
      ready.filter((h): h is NonNullable<typeof h> => h !== null),
      index.closes,
    );
    return items.length > 0
      ? { index: benchmark.name, items, skipped: holdings.length - items.length }
      : null;
  } catch (error) {
    console.error("Index history unavailable", error);
    return null;
  }
}
