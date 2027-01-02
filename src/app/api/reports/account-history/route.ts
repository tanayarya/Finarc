import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeFromParams } from "@/lib/finance/dates";
import { buildAccountHistory } from "@/lib/finance/history-reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind") ?? "MONTH"; // WEEK, MONTH, YEAR, or CUSTOM with from and to
    const accountId = sp.get("accountId"); // optional: specific account
    const custom = kind === "CUSTOM" ? rangeFromParams(sp) : undefined;
    return ok(await buildAccountHistory(kind, accountId, new Date(), custom));
  } catch (e) {
    return handleError(e);
  }
}
