import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { rangeForKind, type DateRangeKind } from "@/lib/finance/dates";
import { prisma } from "@/lib/prisma";
import { readDueLinks } from "@/lib/finance/due-links";
import { buildCashflow } from "@/lib/finance/cashflow";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const kind = (sp.get("kind") ?? "MONTH") as DateRangeKind;
    const fromStr = sp.get("from");
    const toStr = sp.get("to");
    const range = rangeForKind(kind, {
      from: fromStr ? new Date(fromStr) : undefined,
      to: toStr ? new Date(toStr) : undefined,
    });

    const dueLinks = await readDueLinks();
    const txns = await prisma.transaction.findMany({
      where: { occurredAt: { gte: range.from, lte: range.to } },
      select: {
        id: true,
        type: true,
        amount: true,
        category: { select: { name: true, kind: true } },
        account: { select: { name: true, type: true } },
        toAccount: { select: { name: true, type: true } },
        trade: {
          select: {
            action: true,
            holding: { select: { name: true, type: true, assetClass: true } },
          },
        },
      },
    });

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
