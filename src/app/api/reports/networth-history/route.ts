import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeFromParams } from "@/lib/finance/dates";
import { buildNetWorthHistory } from "@/lib/finance/history-reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind") ?? "YEAR"; // WEEK, MONTH, YEAR, or CUSTOM with from and to
    const filter = sp.get("filter") ?? "ALL"; // ALL, ASSETS, LIABILITIES, INVESTMENTS, STOCKS, MF, BONDS, FD, PF, GOLD
    const custom = kind === "CUSTOM" ? rangeFromParams(sp) : undefined;
    return ok(await buildNetWorthHistory(kind, filter, new Date(), custom));
  } catch (e) {
    return handleError(e);
  }
}
