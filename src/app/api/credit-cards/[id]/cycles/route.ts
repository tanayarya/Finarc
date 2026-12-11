import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { loadCardReport } from "@/lib/finance/card-cycles";

export const dynamic = "force-dynamic";

/** Statement cycles, payment status and utilisation trend for one credit card. */
export async function GET(_req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const report = await loadCardReport(ctx.params.id);
    if (!report) return fail("Credit card not found", 404);
    return ok(report);
  } catch (e) {
    return handleError(e);
  }
}
