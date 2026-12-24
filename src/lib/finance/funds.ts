/**
 * "You can't spend what isn't there": one rule shared by the forms (instant
 * message under the amount) and the server (the check that actually decides).
 *
 * Only accounts that hold money are limited. Credit cards and loans are owed,
 * not spent from a balance, so they are never blocked here.
 */
const HOLDS_MONEY = new Set(["SAVINGS", "CASH", "INVESTMENT"]);

export const INSUFFICIENT_BALANCE = "INSUFFICIENT_BALANCE";

export function exceedsBalance(accountType: string, balance: number, amount: number) {
  if (!HOLDS_MONEY.has(accountType)) return false;
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(balance)) return false;
  // Compare whole paise so 0.1 + 0.2 style rounding never blocks an exact amount.
  return Math.round(amount * 100) > Math.round(balance * 100);
}

export function insufficientBalanceMessage(available: string) {
  return `Amount is more than the available balance (${available})`;
}
