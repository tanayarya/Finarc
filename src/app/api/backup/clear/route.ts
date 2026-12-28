import type { NextRequest } from "next/server";
import { refuseOpenPass } from "@/lib/services/app-lock";
import { ok, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const refused = await refuseOpenPass(req);
    if (refused) return refused;

    await prisma.$transaction(async (tx) => {
      // Delete in strict dependency order
      await tx.vaultDocument.deleteMany();
      await tx.portfolioSnapshot.deleteMany();
      await tx.trade.deleteMany();
      await tx.holding.deleteMany();
      await tx.due.deleteMany();
      await tx.transaction.deleteMany();
      await tx.recurringRule.deleteMany();
      await tx.budget.deleteMany();
      await tx.category.deleteMany();
      await tx.account.deleteMany();
      // Keep AppSettings (currency, theme, API keys) — only financial data is cleared
    });
    return ok({ cleared: true });
  } catch (e) {
    return handleError(e);
  }
}
