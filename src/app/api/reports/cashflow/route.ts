import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeFromParams } from "@/lib/finance/dates";
import { prisma } from "@/lib/prisma";
import { loadRefs, withRefs } from "@/lib/services/record-refs";
import { readDueLinks } from "@/lib/finance/due-links";
import { buildCashflow } from "@/lib/finance/cashflow";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const range = rangeFromParams(sp);

    const where = { occurredAt: { gte: range.from, lte: range.to } };
    const [dueLinks, refs, rows, trades, holdings] = await Promise.all([
      readDueLinks(),
      loadRefs(),
      prisma.transaction.findMany({
        where,
        select: {
          id: true,
          type: true,
          amount: true,
          accountId: true,
          fromAccountId: true,
          toAccountId: true,
          categoryId: true,
        },
      }),
      prisma.trade.findMany({
        where: { transaction: where },
        select: { transactionId: true, action: true, holdingId: true },
      }),
      prisma.holding.findMany({ select: { id: true, name: true, type: true, assetClass: true } }),
    ]);
    const holdingById = new Map(holdings.map((h) => [h.id, h]));
    const tradeByTxn = new Map(
      trades.map((t) => [t.transactionId, { action: t.action, holding: holdingById.get(t.holdingId)! }]),
    );
    const txns = rows.map((t) => ({ ...withRefs(t, refs), trade: tradeByTxn.get(t.id) ?? null }));

    const { summary, nodes, links } = buildCashflow(txns, dueLinks);

    return ok({
      range: { kind: range.kind, from: range.from.toISOString(), to: range.to.toISOString(), label: range.label },
      summary,
      nodes,
      links,
    });
  } catch (e) {
    return handleError(e);
  }
}
