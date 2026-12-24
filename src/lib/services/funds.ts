import type { Decimal } from "decimal.js";
import { prisma } from "@/lib/prisma";
import { computeAccountBalance } from "@/lib/finance/balances";
import { exceedsBalance, INSUFFICIENT_BALANCE, insufficientBalanceMessage } from "@/lib/finance/funds";
import { formatCurrency } from "@/lib/format";
import { getAppSettings } from "@/lib/services/settings";

export class InsufficientBalanceError extends Error {
  details: { code: string; available: string };
  constructor(message: string, available: string) {
    super(message);
    this.name = "InsufficientBalanceError";
    this.details = { code: INSUFFICIENT_BALANCE, available };
  }
}

/**
 * Refuses to take more out of a savings, cash or investment account than it
 * holds. Call it before writing anything, for entries a person makes.
 *
 * Automatic entries (recurring rules, interest, backup restore) skip it on
 * purpose: they record what the bank does, and dropping one would leave a hole
 * in the ledger.
 */
export async function assertAvailableBalance(
  accountId: string | null | undefined,
  amount: Decimal | string | number,
) {
  if (!accountId) return;
  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { type: true } });
  if (!account || account.type === "CREDIT" || account.type === "LOAN") return;
  const balance = await computeAccountBalance(accountId);
  if (!exceedsBalance(account.type, balance.toNumber(), Number(amount))) return;
  const { currency } = await getAppSettings();
  throw new InsufficientBalanceError(
    insufficientBalanceMessage(formatCurrency(balance.toFixed(2), currency)),
    balance.toFixed(2),
  );
}
