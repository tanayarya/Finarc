/**
 * Client-side mirror of `applyTxnToBalance` in ./balances.ts, kept free of
 * server imports so charts can replay an account's balance in the browser.
 * The rules must stay identical to the server's ledger:
 *
 *   Asset (SAVINGS, CASH, INVESTMENT): + income, + transfer in, − expense,
 *     − transfer out, − credit/loan payment sent.
 *   CREDIT (amount owed): + expense, − card payment received, − refund (income).
 *   LOAN (amount owed): − loan payment received.
 */

export type LedgerAccountType = "SAVINGS" | "CASH" | "CREDIT" | "LOAN" | "INVESTMENT";

export type LedgerBucket =
  | "income"
  | "transfersIn"
  | "spending"
  | "invested"
  | "transfersOut"
  | "payments"
  | "spend"
  | "paymentsReceived"
  | "refunds"
  | "duesIn"
  | "duesOut";

interface LedgerTx {
  type: "INCOME" | "EXPENSE" | "TRANSFER" | "CREDIT_PAYMENT" | "LOAN_PAYMENT";
  amount: string | number;
  account?: { id: string } | null;
  fromAccount?: { id: string } | null;
  toAccount?: { id: string } | null;
  accountId?: string | null;
  fromAccountId?: string | null;
  toAccountId?: string | null;
  /** Present when the expense bought into an investment holding. */
  trade?: unknown;
  /** Set when the money was lent to or borrowed from someone (or repaid). */
  dueId?: string | null;
}

const idOf = (ref: { id: string } | null | undefined, fallback: string | null | undefined) =>
  ref?.id ?? fallback ?? null;

export function isLiabilityType(type: LedgerAccountType) {
  return type === "CREDIT" || type === "LOAN";
}

/** How a transaction moves this account's balance, and which bucket it belongs to. */
export function classifyForAccount(
  account: { id: string; type: LedgerAccountType },
  tx: LedgerTx,
): { bucket: LedgerBucket; delta: number } | null {
  const amount = Number(tx.amount) || 0;
  const accountId = idOf(tx.account, tx.accountId);
  const fromId = idOf(tx.fromAccount, tx.fromAccountId);
  const toId = idOf(tx.toAccount, tx.toAccountId);
  const me = account.id;

  if (!isLiabilityType(account.type)) {
    // Dues move the balance like income/expense but are labelled apart.
    if (tx.dueId && tx.type === "INCOME" && accountId === me) return { bucket: "duesIn", delta: amount };
    if (tx.dueId && tx.type === "EXPENSE" && accountId === me) return { bucket: "duesOut", delta: -amount };
    if (tx.type === "INCOME" && accountId === me) return { bucket: "income", delta: amount };
    if (tx.type === "EXPENSE" && accountId === me) {
      // Same balance effect; investment buys are only labelled apart.
      return { bucket: tx.trade ? "invested" : "spending", delta: -amount };
    }
    if (tx.type === "TRANSFER") {
      if (fromId === me) return { bucket: "transfersOut", delta: -amount };
      if (toId === me) return { bucket: "transfersIn", delta: amount };
    }
    if ((tx.type === "CREDIT_PAYMENT" || tx.type === "LOAN_PAYMENT") && fromId === me) {
      return { bucket: "payments", delta: -amount };
    }
    return null;
  }

  if (account.type === "CREDIT") {
    if (tx.type === "EXPENSE" && accountId === me) return { bucket: "spend", delta: amount };
    if (tx.type === "CREDIT_PAYMENT" && toId === me) return { bucket: "paymentsReceived", delta: -amount };
    if (tx.type === "INCOME" && accountId === me) return { bucket: "refunds", delta: -amount };
    return null;
  }

  // LOAN
  if (tx.type === "LOAN_PAYMENT" && toId === me) return { bucket: "paymentsReceived", delta: -amount };
  return null;
}
