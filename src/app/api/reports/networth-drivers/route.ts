import { handleError, ok } from "@/lib/api";
import { buildWealthDrivers } from "@/lib/finance/wealth-drivers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok(await buildWealthDrivers());
  } catch (error) {
    return handleError(error);
  }
}
