import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { buildBillsCalendar } from "@/lib/finance/bills-calendar";

export const dynamic = "force-dynamic";

/** One month of recurring payments, card due dates and dues. `?month=YYYY-MM` */
export async function GET(req: NextRequest) {
  try {
    return ok(await buildBillsCalendar(req.nextUrl.searchParams.get("month")));
  } catch (e) {
    return handleError(e);
  }
}
