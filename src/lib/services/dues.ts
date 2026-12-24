import { Decimal } from "decimal.js";
import { prisma } from "@/lib/prisma";
import { linkDueTransaction } from "@/lib/finance/due-links";
import { assertAvailableBalance } from "@/lib/services/funds";

/**
 * Money lent to or borrowed from a person. Shared by the Dues API and the
 * Telegram bot so both record exactly the same rows.
 */

export interface CreateDueInput {
  type: "RECEIVABLE" | "PAYABLE";
  personName: string;
  amount: string;
  description?: string | null;
  dueDate?: Date | null;
  accountId: string;
  notes?: string | null;
  createTransaction: boolean;
}

export async function createDue(input: CreateDueInput) {
  // Lending takes money out of the account, so it has to be there.
  if (input.createTransaction && input.type === "RECEIVABLE") {
    await assertAvailableBalance(input.accountId, input.amount);
  }
  const due = await prisma.due.create({
    data: {
      type: input.type,
      personName: input.personName,
      amount: input.amount,
      description: input.description ?? null,
      dueDate: input.dueDate ?? null,
      accountId: input.accountId,
      notes: input.notes ?? null,
    },
  });

  // Optionally create the corresponding transaction. It moves the balance but is
  // linked to the due so it never counts as spending or income.
  let transactionId: string | null = null;
  if (input.createTransaction) {
    if (input.type === "RECEIVABLE") {
      // Money left your account (you gave it to someone)
      ({ id: transactionId } = await prisma.transaction.create({
        data: {
          type: "EXPENSE",
          amount: input.amount,
          occurredAt: new Date(),
          description: `Lent to ${input.personName}${input.description ? ` — ${input.description}` : ""}`,
          accountId: input.accountId,
        },
      }));
    } else {
      // Money came into your account (someone gave it to you)
      ({ id: transactionId } = await prisma.transaction.create({
        data: {
          type: "INCOME",
          amount: input.amount,
          occurredAt: new Date(),
          description: `Borrowed from ${input.personName}${input.description ? ` — ${input.description}` : ""}`,
          accountId: input.accountId,
        },
      }));
    }
    await linkDueTransaction(transactionId, due.id);
  }

  return { due, transactionId };
}

/** Settle a due in full (no amount) or in part. */
export async function settleDue(
  dueId: string,
  amount?: string | number | null,
) {
  const due = await prisma.due.findUnique({ where: { id: dueId } });
  if (!due) return null;

  const settleAmount = new Decimal(amount ?? due.amount.toString());
  const currentSettled = new Decimal(due.amountSettled.toString());
  const totalAmount = new Decimal(due.amount.toString());
  const newSettled = currentSettled.plus(settleAmount);
  const isFullySettled = newSettled.greaterThanOrEqualTo(totalAmount);

  if (due.type === "PAYABLE") await assertAvailableBalance(due.accountId, settleAmount);

  // Create the return transaction (linked to the due: a repayment, not income or spending)
  let transactionId: string;
  if (due.type === "RECEIVABLE") {
    // Money coming back to you
    ({ id: transactionId } = await prisma.transaction.create({
      data: {
        type: "INCOME",
        amount: settleAmount.toFixed(2),
        occurredAt: new Date(),
        description: `Received from ${due.personName}${due.description ? ` — ${due.description}` : ""}`,
        accountId: due.accountId,
      },
    }));
  } else {
    // You're paying back
    ({ id: transactionId } = await prisma.transaction.create({
      data: {
        type: "EXPENSE",
        amount: settleAmount.toFixed(2),
        occurredAt: new Date(),
        description: `Paid back to ${due.personName}${due.description ? ` — ${due.description}` : ""}`,
        accountId: due.accountId,
      },
    }));
  }
  await linkDueTransaction(transactionId, due.id);

  const updated = await prisma.due.update({
    where: { id: dueId },
    data: {
      amountSettled: newSettled.toFixed(2),
      status: isFullySettled ? "SETTLED" : "PARTIAL",
      settledAt: isFullySettled ? new Date() : null,
    },
  });

  return { due: updated, transactionId };
}

/** Takes back one repayment recorded by settleDue (used by the bot's undo). */
export async function unsettleDue(dueId: string, amount: string) {
  const due = await prisma.due.findUnique({ where: { id: dueId } });
  if (!due) return null;
  const settled = Decimal.max(
    new Decimal(due.amountSettled.toString()).minus(amount),
    0,
  );
  return prisma.due.update({
    where: { id: dueId },
    data: {
      amountSettled: settled.toFixed(2),
      status: settled.isZero() ? "PENDING" : "PARTIAL",
      settledAt: null,
    },
  });
}
