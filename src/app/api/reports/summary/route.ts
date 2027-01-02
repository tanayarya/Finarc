import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeFromParams } from "@/lib/finance/dates";
import { categoryShares, flowOf, flowSeries, loadFlows, summariseFlows } from "@/lib/finance/analytics";
import { readDueLinks } from "@/lib/finance/due-links";
import { loadRefs } from "@/lib/services/record-refs";
import { computeBudgetProgress } from "@/lib/finance/budgets";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const range = rangeFromParams(sp);

    const shared = { refs: loadRefs(), dueLinks: readDueLinks() };
    const [{ rows, dueLinks }, budgets, refs] = await Promise.all([
      loadFlows(range, shared),
      computeBudgetProgress(new Date(), shared),
      shared.refs,
    ]);
    const totals = summariseFlows(rows, dueLinks);
    const accountMap = new Map([...refs.accounts].filter(([, a]) => !a.archived));

    const accountPerformance = Array.from(
      rows.reduce<Map<string, { income: number; expense: number }>>((acc, row) => {
        if (!row.accountId || row.trade || dueLinks.has(row.id)) return acc;
        const cur = acc.get(row.accountId) ?? { income: 0, expense: 0 };
        const flow = flowOf(row, dueLinks);
        if (flow) cur[flow] += Number(row.amount);
        acc.set(row.accountId, cur);
        return acc;
      }, new Map())
    ).map(([id, v]) => {
      const a = accountMap.get(id);
      return {
        id,
        name: a?.name ?? "Unknown",
        type: a?.type ?? "SAVINGS",
        income: round(v.income),
        expense: round(v.expense),
        net: round(v.income - v.expense),
      };
    });

    return ok({
      range: { kind: range.kind, from: range.from.toISOString(), to: range.to.toISOString(), label: range.label },
      totals: {
        income: totals.income.toFixed(2),
        expense: totals.expense.toFixed(2),
        net: totals.net.toFixed(2),
        savingsRate: totals.savingsRate,
      },
      series: flowSeries(range, rows, dueLinks),
      categoryBreakdown: categoryShares(rows, dueLinks),
      accountPerformance,
      budgets: budgets.map((p) => ({
        id: p.budget.id,
        name: p.budget.name,
        period: p.budget.period,
        category: p.budget.category.name,
        allocated: p.allocated.toFixed(2),
        spent: p.spent.toFixed(2),
        remaining: p.remaining.toFixed(2),
        usage: p.usage,
        status: p.status,
      })),
    });
  } catch (e) {
    return handleError(e);
  }
}

function round(n: number, dp = 2) {
  return Math.round(n * 10 ** dp) / 10 ** dp;
}
