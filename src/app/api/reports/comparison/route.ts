import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeForKind, previousRange, financeDayLabel, type DateRangeKind } from "@/lib/finance/dates";
import { totalsForRange, categoryBreakdown } from "@/lib/finance/analytics";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = (sp.get("kind") ?? "MONTH") as DateRangeKind;
    const fromStr = sp.get("from");
    const toStr = sp.get("to");
    // Custom ranges used to be ignored here, so they always compared the last 30 days.
    const range = rangeForKind(kind, {
      from: fromStr ? new Date(fromStr) : undefined,
      to: toStr ? new Date(toStr) : undefined,
    });
    const prev = previousRange(range);
    if (range.kind === "CUSTOM") {
      const days = Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000);
      range.label = `${financeDayLabel(range.from)} – ${financeDayLabel(range.to)}`;
      prev.label = days === 1 ? "The day before" : `The ${days} days before`;
    }

    const [current, previous, currentCats, prevCats] = await Promise.all([
      totalsForRange(range),
      totalsForRange(prev),
      categoryBreakdown(range),
      categoryBreakdown(prev),
    ]);

    return ok({
      current: {
        label: range.label,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        income: current.income.toFixed(2),
        expense: current.expense.toFixed(2),
        net: current.net.toFixed(2),
        savingsRate: current.savingsRate,
        categories: currentCats,
      },
      previous: {
        label: prev.label,
        from: prev.from.toISOString(),
        to: prev.to.toISOString(),
        income: previous.income.toFixed(2),
        expense: previous.expense.toFixed(2),
        net: previous.net.toFixed(2),
        savingsRate: previous.savingsRate,
        categories: prevCats,
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
