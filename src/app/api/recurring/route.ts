import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { createRecurringRule } from "@/lib/services/recurring";
import { loadRefs } from "@/lib/services/record-refs";
import { serialize } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [rules, refs, holdings] = await Promise.all([
      prisma.recurringRule.findMany({ orderBy: { nextRunDate: "asc" } }),
      loadRefs(),
      prisma.holding.findMany({ where: { sipRuleId: { not: null } } }),
    ]);
    const rows = rules.map((rule) => ({
      ...rule,
      account: (rule.accountId && refs.accounts.get(rule.accountId)) || null,
      toAccount: (rule.toAccountId && refs.accounts.get(rule.toAccountId)) || null,
      category: (rule.categoryId && refs.categories.get(rule.categoryId)) || null,
      sipHoldings: holdings.filter((h) => h.sipRuleId === rule.id),
    }));
    return ok(serialize(rows));
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rule = await createRecurringRule(body);
    return ok(serialize(rule), 201);
  } catch (e) {
    return handleError(e);
  }
}
