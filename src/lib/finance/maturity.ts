const DAY_MS = 86_400_000;

export interface MaturingHolding {
  type: string;
  assetClass: string;
  invested: number;
  interestRate: number | null;
  interestFreq: string | null;
  maturityDate: string | null;
  bondTdsRate?: number | null;
  purchaseDate: string;
  fixedIncomeLots?: { amount: number; occurredAt: string }[];
}

/**
 * What a deposit or bond pays on its last day, counted the way holdings are
 * valued: simple interest by days. Interest that is paid out along the way has
 * already reached the account, so only the money put in comes back at the end.
 */
export function maturityPayout(holding: MaturingHolding): { total: number; interest: number } | null {
  if (!holding.maturityDate || !(holding.invested > 0)) return null;
  const end = new Date(holding.maturityDate).getTime();
  const rate = holding.interestRate ?? 0;
  if (holding.interestFreq !== "ON_MATURITY" || rate <= 0) return { total: holding.invested, interest: 0 };

  const earn = (principal: number, from: string) =>
    (principal * rate * Math.max(0, Math.round((end - new Date(from).getTime()) / DAY_MS))) / 36500;
  const lots = holding.fixedIncomeLots ?? [];
  let interest =
    holding.assetClass === "RECURRING_DEPOSIT" && lots.length > 0
      ? lots.reduce((sum, lot) => sum + earn(lot.amount, lot.occurredAt), 0)
      : earn(holding.invested, holding.purchaseDate);
  if (holding.type === "BOND") interest *= 1 - (holding.bondTdsRate ?? 10) / 100;
  interest = Math.round(interest * 100) / 100;
  return { total: holding.invested + interest, interest };
}
