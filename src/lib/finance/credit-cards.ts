import { Decimal } from "decimal.js";
import { addMonths, differenceInCalendarDays, endOfDay, startOfDay } from "date-fns";

import type { Account, Transaction } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { applyTxnToBalance } from "@/lib/finance/balances";
import { toMoney, ZERO } from "@/lib/money";

export function nextCreditDueDate(dueDay: number, anchor = new Date()) {
  const today = startOfDay(anchor);
  const day = clampBillingDay(dueDay);
  let dueDate = withBillingDay(today, day);
  if (dueDate < today) dueDate = withBillingDay(addMonths(today, 1), day);
  return dueDate;
}

export function daysUntilCreditDue(dueDay: number, anchor = new Date()) {
  return differenceInCalendarDays(nextCreditDueDate(dueDay, anchor), startOfDay(anchor));
}

export function dueMonthRelation(statementDay: number | null | undefined, dueDay: number | null | undefined) {
  if (!statementDay || !dueDay) return null;
  return dueDay <= statementDay ? "next_month" : "same_month";
}

export function statementDateForDueDate(dueDate: Date, statementDay: number, dueDay: number) {
  const statementMonth = dueDay <= statementDay ? addMonths(startOfDay(dueDate), -1) : startOfDay(dueDate);
  return withBillingDay(statementMonth, clampBillingDay(statementDay));
}

/**
 * The statement a payment made on `paymentDate` settles: the one whose due date
 * is next. Between a due date and the next statement date that statement hasn't
 * been issued yet, so the payment belongs to the last one issued instead
 * (paying it then is late, not an early payment of unbilled spend).
 */
export function statementDateForPayment(paymentDate: Date, statementDay: number, dueDay: number) {
  const dueDate = nextCreditDueDate(dueDay, paymentDate);
  const statementDate = statementDateForDueDate(dueDate, statementDay, dueDay);
  if (statementDate <= startOfDay(paymentDate)) return statementDate;
  return withBillingDay(addMonths(statementDate, -1), clampBillingDay(statementDay));
}

type CardAccount = Pick<Account, "id" | "type" | "openingBalance" | "statementDay" | "dueDay">;
type CardTxn = Pick<Transaction, "type" | "amount" | "accountId" | "fromAccountId" | "toAccountId" | "occurredAt">;

export async function computeCreditStatementPaymentAmount(accountId: string, paymentDate = new Date()) {
  const [account, txns] = await Promise.all([
    prisma.account.findUnique({ where: { id: accountId } }),
    prisma.transaction.findMany({
      where: {
        OR: [{ accountId }, { fromAccountId: accountId }, { toAccountId: accountId }],
        occurredAt: { lte: endOfDay(paymentDate) },
      },
      select: { type: true, amount: true, accountId: true, fromAccountId: true, toAccountId: true, occurredAt: true },
    }),
  ]);
  if (!account || account.type !== "CREDIT") throw new Error("Credit account not found");
  return statementPaymentAmount(account, txns, paymentDate);
}

/** What paying a card on `paymentDate` takes: its last statement less what was paid or refunded since. */
export function statementPaymentAmount(account: CardAccount, txns: CardTxn[], paymentDate: Date) {
  const paymentEnd = endOfDay(paymentDate);
  const balanceAt = (until: Date) =>
    txns.reduce(
      (balance, txn) => (txn.occurredAt <= until ? applyTxnToBalance(account, balance, txn) : balance),
      toMoney(account.openingBalance),
    );

  const currentBalance = balanceAt(paymentEnd);
  if (currentBalance.lte(0)) return ZERO;
  if (!account.statementDay || !account.dueDay) return currentBalance;

  const statementEnd = endOfDay(statementDateForPayment(paymentDate, account.statementDay, account.dueDay));
  const statementBalance = balanceAt(statementEnd);
  if (statementBalance.lte(0)) return ZERO;

  const credits = txns
    .filter(
      (txn) =>
        txn.occurredAt > statementEnd &&
        txn.occurredAt <= paymentEnd &&
        ((txn.type === "CREDIT_PAYMENT" && txn.toAccountId === account.id) ||
          (txn.type === "INCOME" && txn.accountId === account.id)),
    )
    .reduce((total, txn) => total.plus(txn.amount.toString()), new Decimal(0));
  const statementDue = Decimal.max(statementBalance.minus(credits), 0);
  return Decimal.min(statementDue, currentBalance);
}

export function withBillingDay(date: Date, day: number) {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return startOfDay(new Date(date.getFullYear(), date.getMonth(), Math.min(day, lastDay)));
}

export function clampBillingDay(day: number) {
  return Math.min(Math.max(day, 1), 28);
}
