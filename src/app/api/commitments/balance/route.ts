import { handleError, ok } from "@/lib/api";
import { getBalanceForecast } from "@/lib/services/balance-forecast";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok(await getBalanceForecast());
  } catch (error) {
    return handleError(error);
  }
}
