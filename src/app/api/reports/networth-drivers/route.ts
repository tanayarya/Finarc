import { NextRequest } from "next/server";
import { handleError, ok } from "@/lib/api";
import { rangeFromParams } from "@/lib/finance/dates";
import { buildWealthDrivers } from "@/lib/finance/wealth-drivers";

export const dynamic = "force-dynamic";

/** The last 12 months, or `kind=CUSTOM` with from and to. */
export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    return ok(await buildWealthDrivers(new Date(), sp.get("kind") === "CUSTOM" ? rangeFromParams(sp) : undefined));
  } catch (error) {
    return handleError(error);
  }
}
