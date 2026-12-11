import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { serialize } from "@/lib/serialize";
import { settleDue } from "@/lib/services/dues";

export const dynamic = "force-dynamic";

export async function PATCH(req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const body = await req.json();
    const due = await prisma.due.findUnique({ where: { id: ctx.params.id } });
    if (!due) return fail("Due not found", 404);

    // Settle (full or partial)
    if (body.action === "settle") {
      const settled = await settleDue(due.id, body.amount);
      const updated = settled!.due;

      return ok(serialize(updated));
    }

    // General update
    const updated = await prisma.due.update({
      where: { id: ctx.params.id },
      data: {
        personName: body.personName,
        description: body.description,
        dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
        notes: body.notes,
      },
    });

    return ok(serialize(updated));
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(_req: NextRequest, ctx: { params: { id: string } }) {
  try {
    await prisma.due.delete({ where: { id: ctx.params.id } });
    return ok({ id: ctx.params.id });
  } catch (e) {
    return handleError(e);
  }
}
