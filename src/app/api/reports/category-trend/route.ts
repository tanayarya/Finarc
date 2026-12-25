import { handleError, ok } from "@/lib/api";
import { buildCategoryTrend } from "@/lib/finance/category-trend";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return ok(await buildCategoryTrend());
  } catch (error) {
    return handleError(error);
  }
}
