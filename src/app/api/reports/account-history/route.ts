import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { buildAccountHistory } from "@/lib/finance/history-reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind") ?? "MONTH"; // WEEK, MONTH, YEAR
    const accountId = sp.get("accountId"); // optional: specific account
    return ok(await buildAccountHistory(kind, accountId));
  } catch (e) {
    return handleError(e);
  }
}
