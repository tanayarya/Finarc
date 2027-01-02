import { NextRequest } from "next/server";
import { fail, ok, handleError } from "@/lib/api";
import { readDueLinks } from "@/lib/finance/due-links";
import { prisma } from "@/lib/prisma";
import { deleteTransaction, updateTransaction } from "@/lib/services/transactions";
import { serialize } from "@/lib/serialize";

export const dynamic = "force-dynamic";

/** One transaction, as the list shows it. */
export async function GET(_req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const [txn, dueLinks] = await Promise.all([
      prisma.transaction.findUnique({
        where: { id: ctx.params.id },
        include: { category: true, account: true, fromAccount: true, toAccount: true, trade: { include: { holding: true } } },
      }),
      readDueLinks(),
    ]);
    if (!txn) return fail("Transaction not found", 404);
    return ok({ ...serialize(txn), dueId: dueLinks.get(txn.id) ?? null });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const body = await req.json();
    const txn = await updateTransaction(ctx.params.id, body);
    return ok(serialize(txn));
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: { id: string } }) {
  try {
    await deleteTransaction(ctx.params.id);
    return ok({ id: ctx.params.id });
  } catch (e) {
    return handleError(e);
  }
}
