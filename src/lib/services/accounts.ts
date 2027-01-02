import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { accountCreateSchema, accountUpdateSchema } from "@/lib/validators";
import { balanceFrom, ledgerSums, touching } from "@/lib/finance/balances";
import { toMoney, ZERO } from "@/lib/money";
import type { DateRange } from "@/lib/finance/dates";
import { loadRefs, withRefs } from "@/lib/services/record-refs";
import { readDueLinks, type DueLinks } from "@/lib/finance/due-links";

export interface AccountPeriodInsights {
  range: { kind: DateRange["kind"]; from: Date; to: Date; label: string };
  totalCredits: string;
  totalDebits: string;
  incomeReceived: string;
  interestCredited: string;
  cardSpend: string;
  paymentsReceived: string;
  refundsReceived: string;
  topCategories: Array<{ categoryId: string; name: string; color: string | null; amount: string }>;
  transactionCount: number;
}

export async function createAccount(raw: z.infer<typeof accountCreateSchema>) {
  const input = accountCreateSchema.parse(raw);
  return prisma.account.create({
    data: {
      name: input.name,
      type: input.type,
      currency: input.currency,
      openingBalance: input.openingBalance,
      creditLimit: input.creditLimit ?? null,
      statementDay: input.statementDay ?? null,
      dueDay: input.dueDay ?? null,
      loanPrincipal: input.loanPrincipal ?? null,
      loanStartDate: input.loanStartDate ?? null,
      loanEndDate: input.loanEndDate ?? null,
      institution: input.institution ?? null,
      notes: input.notes ?? null,
      savingsInterestRate: input.type === "SAVINGS" ? input.savingsInterestRate ?? null : null,
      savingsInterestFrequency: input.type === "SAVINGS" ? input.savingsInterestFrequency ?? null : null,
      color: input.color ?? null,
      icon: input.icon ?? null,
    },
  });
}

export async function updateAccount(id: string, raw: z.infer<typeof accountUpdateSchema>) {
  const input = accountUpdateSchema.parse(raw);
  // Manual balance editing is intentionally not supported. openingBalance is locked
  // to preserve the ledger guarantee.
  return prisma.account.update({
    where: { id },
    data: {
      name: input.name,
      creditLimit: input.creditLimit ?? undefined,
      statementDay: input.statementDay ?? undefined,
      dueDay: input.dueDay ?? undefined,
      institution: input.institution ?? undefined,
      notes: input.notes ?? undefined,
      savingsInterestRate: input.savingsInterestRate === undefined ? undefined : input.savingsInterestRate,
      savingsInterestFrequency: input.savingsInterestFrequency === undefined ? undefined : input.savingsInterestFrequency,
      color: input.color ?? undefined,
      icon: input.icon ?? undefined,
      archived: input.archived ?? undefined,
    },
  });
}

export async function listAccountsWithBalance(options: { includeArchived?: boolean } = {}) {
  const [accounts, sums] = await Promise.all([
    prisma.account.findMany({
      where: options.includeArchived ? undefined : { archived: false },
      orderBy: [{ type: "asc" }, { createdAt: "asc" }],
    }),
    ledgerSums(),
  ]);
  return accounts.map((a) => ({ ...a, balance: balanceFrom(a, sums).toFixed(2) }));
}

export async function getAccountDetails(id: string, range?: DateRange) {
  const accountTransactionsWhere = touching(id);
  const [refs, sums, recent, periodTransactions, dueLinks] = await Promise.all([
    loadRefs(),
    ledgerSums(accountTransactionsWhere),
    prisma.transaction.findMany({
      where: accountTransactionsWhere,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 25,
    }),
    range
      ? prisma.transaction.findMany({
          where: {
            AND: [
              accountTransactionsWhere,
              { occurredAt: { gte: range.from, lte: range.to } },
            ],
          },
          select: {
            id: true,
            type: true,
            amount: true,
            accountId: true,
            fromAccountId: true,
            toAccountId: true,
            notes: true,
            categoryId: true,
            trade: { select: { id: true } },
          },
        })
      : Promise.resolve([]),
    readDueLinks(),
  ]);
  const account = refs.accounts.get(id);
  if (!account) return null;

  const insights = range && (account.type === "SAVINGS" || account.type === "CREDIT")
    ? buildAccountPeriodInsights(
        account.type,
        id,
        range,
        periodTransactions.map((t) => ({ ...t, category: (t.categoryId && refs.categories.get(t.categoryId)) || null })),
        dueLinks,
      )
    : null;

  return {
    account,
    balance: balanceFrom(account, sums).toFixed(2),
    recentTransactions: recent.map((t) => withRefs(t, refs)),
    insights,
  };
}

type InsightTransaction = {
  id: string;
  type: string;
  amount: Prisma.Decimal;
  accountId: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  notes: string | null;
  categoryId: string | null;
  category: { id: string; name: string; color: string | null } | null;
  trade: { id: string } | null;
};

function buildAccountPeriodInsights(
  accountType: "SAVINGS" | "CREDIT",
  accountId: string,
  range: DateRange,
  transactions: InsightTransaction[],
  dueLinks: DueLinks = new Map()
): AccountPeriodInsights {
  let totalCredits = ZERO;
  let totalDebits = ZERO;
  let incomeReceived = ZERO;
  let interestCredited = ZERO;
  let cardSpend = ZERO;
  let paymentsReceived = ZERO;
  let refundsReceived = ZERO;
  const categories = new Map<string, { categoryId: string; name: string; color: string | null; amount: ReturnType<typeof toMoney> }>();

  for (const transaction of transactions) {
    const amount = toMoney(transaction.amount);
    // Money lent or borrowed still counts as credited/debited, but not as income or spend.
    const isDue = dueLinks.has(transaction.id);
    const isIncome = transaction.type === "INCOME" && transaction.accountId === accountId;
    const isExpense = transaction.type === "EXPENSE" && transaction.accountId === accountId;
    const isTransferIn = transaction.type === "TRANSFER" && transaction.toAccountId === accountId;
    const isTransferOut = transaction.type === "TRANSFER" && transaction.fromAccountId === accountId;
    const isCardPayment = transaction.type === "CREDIT_PAYMENT" && transaction.toAccountId === accountId;
    const isPaymentOut = (transaction.type === "CREDIT_PAYMENT" || transaction.type === "LOAN_PAYMENT") && transaction.fromAccountId === accountId;

    if (accountType === "SAVINGS") {
      if (isIncome) {
        if (!isDue) incomeReceived = incomeReceived.plus(amount);
        totalCredits = totalCredits.plus(amount);
        if (transaction.notes?.startsWith("SAVINGS_INTEREST:")) interestCredited = interestCredited.plus(amount);
      }
      if (isTransferIn) totalCredits = totalCredits.plus(amount);
      if (isExpense || isTransferOut || isPaymentOut) totalDebits = totalDebits.plus(amount);
    } else {
      if (isExpense && !isDue) cardSpend = cardSpend.plus(amount);
      if (isCardPayment) paymentsReceived = paymentsReceived.plus(amount);
      if (isIncome && !isDue) refundsReceived = refundsReceived.plus(amount);
    }

    if (isExpense && !transaction.trade && transaction.categoryId && transaction.category) {
      const current = categories.get(transaction.categoryId) ?? {
        categoryId: transaction.category.id,
        name: transaction.category.name,
        color: transaction.category.color,
        amount: ZERO,
      };
      current.amount = current.amount.plus(amount);
      categories.set(transaction.categoryId, current);
    }
  }

  return {
    range: { kind: range.kind, from: range.from, to: range.to, label: range.label },
    totalCredits: totalCredits.toFixed(2),
    totalDebits: totalDebits.toFixed(2),
    incomeReceived: incomeReceived.toFixed(2),
    interestCredited: interestCredited.toFixed(2),
    cardSpend: cardSpend.toFixed(2),
    paymentsReceived: paymentsReceived.toFixed(2),
    refundsReceived: refundsReceived.toFixed(2),
    topCategories: Array.from(categories.values())
      .sort((a, b) => b.amount.comparedTo(a.amount))
      .slice(0, 3)
      .map((category) => ({ ...category, amount: category.amount.toFixed(2) })),
    transactionCount: transactions.length,
  };
}

export async function archiveAccount(id: string) {
  return prisma.account.update({ where: { id }, data: { archived: true } });
}
