/**
 * The broad index a portfolio is measured against, chosen by the app currency.
 * Currencies without one here simply don't get the comparison.
 */
export interface Benchmark {
  symbol: string;
  name: string;
}

export const BENCHMARKS: Record<string, Benchmark> = {
  INR: { symbol: "^NSEI", name: "Nifty 50" },
  USD: { symbol: "^GSPC", name: "S&P 500" },
  EUR: { symbol: "^STOXX50E", name: "Euro Stoxx 50" },
  GBP: { symbol: "^FTSE", name: "FTSE 100" },
  AUD: { symbol: "^AXJO", name: "ASX 200" },
  CAD: { symbol: "^GSPTSE", name: "S&P/TSX" },
  SGD: { symbol: "^STI", name: "Straits Times Index" },
  JPY: { symbol: "^N225", name: "Nikkei 225" },
  CHF: { symbol: "^SSMI", name: "Swiss Market Index" },
};

export const benchmarkFor = (currency: string): Benchmark | null => BENCHMARKS[currency] ?? null;

/** A day ("YYYY-MM-DD") and the index's close on it, oldest first. */
export type IndexClose = [day: string, close: number];

export interface ComparableHolding {
  id: string;
  name: string;
  assetClass: string;
  /** Cost of what is still held. */
  invested: number;
  value: number;
  buys: Array<{ day: string; amount: number }>;
}

export interface IndexComparison {
  id: string;
  name: string;
  assetClass: string;
  invested: number;
  value: number;
  /** What the same money, put in on the same days, would be worth in the index. */
  indexValue: number;
  /** Return ahead of the index, in percentage points of the money invested. */
  points: number;
  since: string;
}

/** The last close on or before `day` (or the first one known). */
export function closeOn(closes: IndexClose[], day: string): number | null {
  if (closes.length === 0) return null;
  let lo = 0;
  let hi = closes.length - 1;
  if (day < closes[0][0]) return closes[0][1];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (closes[mid][0] <= day) lo = mid;
    else hi = mid - 1;
  }
  return closes[lo][1];
}

/**
 * Each holding against the index over the same days. The cost of what is still
 * held is spread over its buy dates in proportion to what each buy put in, which
 * is how average cost treats units too, so part-sold holdings compare fairly.
 */
export function compareWithIndex(holdings: ComparableHolding[], closes: IndexClose[]): IndexComparison[] {
  const latest = closes[closes.length - 1]?.[1];
  if (!latest) return [];
  return holdings.flatMap((holding) => {
    const buys = holding.buys.filter((buy) => buy.amount > 0);
    const put = buys.reduce((sum, buy) => sum + buy.amount, 0);
    if (!(holding.invested > 0) || !(put > 0)) return [];
    const growth = buys.reduce((sum, buy) => sum + (buy.amount / put) * (latest / closeOn(closes, buy.day)!), 0);
    const indexValue = holding.invested * growth;
    return [
      {
        id: holding.id,
        name: holding.name,
        assetClass: holding.assetClass,
        invested: round(holding.invested),
        value: round(holding.value),
        indexValue: round(indexValue),
        points: round(((holding.value - indexValue) / holding.invested) * 100),
        since: buys.reduce((min, buy) => (buy.day < min ? buy.day : min), buys[0].day),
      },
    ];
  });
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
