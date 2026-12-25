import { handleError, ok } from "@/lib/api";
import { getBenchmarkReport } from "@/lib/services/benchmark";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok(await getBenchmarkReport());
  } catch (error) {
    return handleError(error);
  }
}
