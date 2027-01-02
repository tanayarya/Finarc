import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { financeDayCount, previousRange, rangeFromParams } from "@/lib/finance/dates";
import { categoryShares, flowsIn, loadFlows, summariseFlows } from "@/lib/finance/analytics";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const range = rangeFromParams(sp);
    const prev = previousRange(range);
    if (range.kind === "CUSTOM") {
      const days = financeDayCount(range.from, range.to);
      prev.label = days === 1 ? "The day before" : `The ${days} days before`;
    }

    // The earlier period ends where this one starts, so one read covers both.
    const { rows, dueLinks } = await loadFlows({ from: prev.from, to: range.to });
    const currentRows = flowsIn(rows, range);
    const previousRows = flowsIn(rows, prev);
    const current = summariseFlows(currentRows, dueLinks);
    const previous = summariseFlows(previousRows, dueLinks);

    return ok({
      current: {
        label: range.label,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        income: current.income.toFixed(2),
        expense: current.expense.toFixed(2),
        net: current.net.toFixed(2),
        savingsRate: current.savingsRate,
        categories: categoryShares(currentRows, dueLinks),
      },
      previous: {
        label: prev.label,
        from: prev.from.toISOString(),
        to: prev.to.toISOString(),
        income: previous.income.toFixed(2),
        expense: previous.expense.toFixed(2),
        net: previous.net.toFixed(2),
        savingsRate: previous.savingsRate,
        categories: categoryShares(previousRows, dueLinks),
      },
    });
  } catch (e) {
    return handleError(e);
  }
}
