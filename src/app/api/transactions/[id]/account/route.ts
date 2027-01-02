import { NextRequest } from "next/server";
import { z } from "zod";
import { handleError, ok } from "@/lib/api";
import { serialize } from "@/lib/serialize";
import { moveTransactionToAccount } from "@/lib/services/transactions";

export const dynamic = "force-dynamic";

const schema = z.object({ accountId: z.string().min(1) });

/** Moves an income or expense to another account, under the same rules as a new one. */
export async function PATCH(req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const { accountId } = schema.parse(await req.json());
    return ok(serialize(await moveTransactionToAccount(ctx.params.id, accountId)));
  } catch (e) {
    return handleError(e);
  }
}
