"use client";

import { useAccounts } from "@/hooks/use-data";
import { useCurrency } from "@/components/currency-provider";
import { exceedsBalance, INSUFFICIENT_BALANCE, insufficientBalanceMessage } from "@/lib/finance/funds";
import { ApiError } from "@/lib/fetcher";

/**
 * What the chosen account can pay, for the message under an amount field.
 * `error` is set while the amount is more than the account holds.
 */
export function useFundsCheck(accountId: string | null | undefined, amount: number) {
  const { data: accounts } = useAccounts();
  const { formatCurrency } = useCurrency();
  const account = accountId ? accounts?.find((a) => a.id === accountId) : undefined;
  if (!account || !["SAVINGS", "CASH", "INVESTMENT"].includes(account.type)) return { available: null, error: null };
  const available = formatCurrency(account.balance);
  return {
    available,
    error: exceedsBalance(account.type, Number(account.balance), amount) ? insufficientBalanceMessage(available) : null,
  };
}

/** The server's "not enough balance" answer, to show by the field instead of in a toast. */
export function fundsErrorMessage(e: unknown) {
  return e instanceof ApiError && (e.details as { code?: string } | undefined)?.code === INSUFFICIENT_BALANCE
    ? e.message
    : null;
}
