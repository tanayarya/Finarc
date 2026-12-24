import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/services/settings";

/**
 * Yahoo quotes a share in the currency of its exchange (dollars for Apple), but
 * Finarc keeps every amount in the app's currency. These helpers convert.
 */

export interface StockQuote {
  price: number;
  currency: string;
}

/** London shares are quoted in pence ("GBp"), Johannesburg in cents, and so on. */
export function wholeUnits(quote: StockQuote): StockQuote {
  if (quote.currency === "GBp" || quote.currency === "GBX") return { price: quote.price / 100, currency: "GBP" };
  if (quote.currency === "ZAc") return { price: quote.price / 100, currency: "ZAR" };
  if (quote.currency === "ILA") return { price: quote.price / 100, currency: "ILS" };
  return quote;
}

/**
 * The price to store. `rate` is app-currency units per quote-currency unit, or
 * null when it could not be fetched.
 *
 * Holdings saved before conversion existed may hold dollar prices as they were.
 * Mixing the two would show a false 90x gain, so when the two scales are far
 * apart the one that matches what was paid (`reference`) is kept.
 */
export function priceInAppCurrency(raw: number, rate: number | null, reference?: number | null): number | null {
  const paid = reference && reference > 0 ? reference : null;
  if (rate === null) {
    // Without a rate, only a price already on the holding's own scale is safe to use.
    return paid && Math.abs(Math.log(raw / paid)) < Math.log(4) ? raw : null;
  }
  const converted = raw * rate;
  const scalesFarApart = rate > 5 || rate < 0.2;
  if (paid && scalesFarApart && Math.abs(Math.log(raw / paid)) < Math.abs(Math.log(converted / paid))) return raw;
  return converted;
}

async function yahooQuote(symbol: string): Promise<StockQuote | null> {
  try {
    const { default: YahooFinance } = await import("yahoo-finance2");
    const yahooFinance = new (YahooFinance as any)();
    const quote = await yahooFinance.quote(symbol);
    const price = quote?.regularMarketPrice;
    return typeof price === "number" ? { price, currency: quote?.currency ?? "" } : null;
  } catch {
    return null;
  }
}

/** Latest price of a share in the app's currency. `rates` is reused across one refresh. */
export async function fetchStockPrice(
  symbol: string,
  reference?: number | null,
  rates: Map<string, number | null> = new Map(),
): Promise<number | null> {
  const [quote, settings] = await Promise.all([yahooQuote(symbol), getAppSettings()]);
  if (!quote) return null;
  const { price, currency } = wholeUnits(quote);
  if (!currency || currency === settings.currency) return price;

  const pair = `${currency}${settings.currency}=X`;
  if (!rates.has(pair)) rates.set(pair, (await yahooQuote(pair))?.price ?? null);
  return priceInAppCurrency(price, rates.get(pair) ?? null, reference);
}

/** What was paid per unit for a share already held, to keep new prices on the same scale. */
export async function paidPriceFor(symbol: string) {
  const holding = await prisma.holding.findFirst({
    where: { symbol, type: "STOCK", archived: false },
    select: { avgBuyPrice: true },
  });
  return holding ? Number(holding.avgBuyPrice) : null;
}
