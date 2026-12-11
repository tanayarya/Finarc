import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { buildNetWorthHistory } from "@/lib/finance/history-reports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = sp.get("kind") ?? "YEAR"; // WEEK, MONTH, YEAR
    const filter = sp.get("filter") ?? "ALL"; // ALL, ASSETS, LIABILITIES, INVESTMENTS, STOCKS, MF, BONDS, FD, PF, GOLD
    return ok(await buildNetWorthHistory(kind, filter));
  } catch (e) {
    return handleError(e);
  }
}
