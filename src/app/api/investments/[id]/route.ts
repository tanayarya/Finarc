import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { Decimal } from "decimal.js";
import { syncHoldingInterestRule } from "@/lib/services/investments";
import { assertAvailableBalance } from "@/lib/services/funds";

export const dynamic = "force-dynamic";

function requiredPositiveDecimal(value: unknown, label: string) {
  if ((typeof value !== "number" && typeof value !== "string") || value === "") {
    throw new Error(`${label} is required`);
  }
  const decimal = new Decimal(value);
  if (!decimal.isFinite() || !decimal.greaterThan(0)) {
    throw new Error(`${label} must be greater than zero`);
  }
  return decimal;
}

/**
 * Reconcile a holding's total units/weighted average through its latest buy lot.
 * The trade, holding total, and linked ledger transaction change atomically.
 */
export async function PATCH(req: NextRequest, ctx: { params: { id: string } }) {
  try {
    const holdingId = ctx.params.id;
    const body = await req.json();
    const { tradeId, amount } = body;
    let { units, pricePerUnit } = body;

    const holding = await prisma.holding.findUnique({ where: { id: holdingId } });
    if (!holding) return fail("Holding not found", 404);

    if (holding.assetClass === "RECURRING_DEPOSIT" && body.recurringAmount !== undefined) {
      const recurringAmount = new Decimal(body.recurringAmount);
      if (!recurringAmount.greaterThan(0)) return fail("Recurring amount must be greater than zero", 400);
      await prisma.holding.update({
        where: { id: holdingId },
        data: {
          interestRate: body.interestRate !== undefined ? new Decimal(body.interestRate).toFixed(4) : undefined,
          maturityDate: body.maturityDate ? new Date(body.maturityDate) : undefined,
          interestFreq: "ON_MATURITY",
        },
      });
      if (holding.sipRuleId) {
        await prisma.recurringRule.update({
          where: { id: holding.sipRuleId },
          data: {
            amount: recurringAmount.toFixed(2),
            endDate: body.maturityDate ? new Date(body.maturityDate) : undefined,
          },
        });
      }
      return ok({ updated: true });
    }

    if (holding.type === "BOND" && (body.interestRate !== undefined || body.interestFreq !== undefined || body.maturityDate !== undefined || body.bondPayoutDay !== undefined || body.bondTdsRate !== undefined) && !body.tradeId) {
      await prisma.holding.update({
        where: { id: holdingId },
        data: {
          interestRate: body.interestRate !== undefined ? new Decimal(body.interestRate).toFixed(4) : undefined,
          interestFreq: body.interestFreq,
          maturityDate: body.maturityDate ? new Date(body.maturityDate) : undefined,
          bondPayoutDay: body.bondPayoutDay === null ? null : body.bondPayoutDay !== undefined ? Number(body.bondPayoutDay) : undefined,
          bondTdsRate: body.bondTdsRate !== undefined ? new Decimal(body.bondTdsRate).toFixed(4) : undefined,
        },
      });
      await syncHoldingInterestRule(holdingId);
      return ok({ updated: true });
    }

    if (!tradeId) return fail("tradeId required", 400);

    let trade;
    if (tradeId === "latest") {
      // Find the most recent BUY trade for this holding
      trade = await prisma.trade.findFirst({
        where: { holdingId, action: { in: ["BUY", "SIP_BUY"] } },
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      });
      if (!trade) {
        // No trade exists — just update the holding directly
        const newUnits = requiredPositiveDecimal(units, "Units");
        const newPrice = requiredPositiveDecimal(pricePerUnit, "Average buy price");
        await prisma.holding.update({
          where: { id: holdingId },
          data: {
            units: newUnits.toFixed(6),
            avgBuyPrice: newPrice.toFixed(4),
            currentPrice: newPrice.toFixed(4),
          },
        });
        return ok({ updated: true, note: "No trade record — holding updated directly" });
      }
    } else {
      trade = await prisma.trade.findUnique({ where: { id: tradeId } });
      if (!trade || trade.holdingId !== holdingId) return fail("Trade not found", 404);
    }

    const isAmountOnly = holding.type === "BOND" || holding.type === "FIXED_DEPOSIT" || holding.assetClass === "RECURRING_DEPOSIT";
    if (isAmountOnly && amount !== undefined) {
      units = amount;
      pricePerUnit = 1;
    }

    const oldUnits = new Decimal(trade.units.toString());
    const oldPrice = new Decimal(trade.price.toString());
    const oldAmount = oldUnits.mul(oldPrice);

    let newUnits = units === undefined
      ? new Decimal(trade.units.toString())
      : requiredPositiveDecimal(units, "Units");
    let newPrice = pricePerUnit === undefined
      ? new Decimal(trade.price.toString())
      : requiredPositiveDecimal(pricePerUnit, "Average buy price");

    // The edit dialog shows the holding's total units and weighted average,
    // not a single purchase lot. Reconcile the latest buy lot so the saved
    // holding precisely matches those values after all historic buys/sells.
    if (tradeId === "latest" && body.editScope === "holding" && !isAmountOnly) {
      const [buyTrades, sellTrades] = await Promise.all([
        prisma.trade.findMany({ where: { holdingId, action: { in: ["BUY", "SIP_BUY"] } } }),
        prisma.trade.findMany({ where: { holdingId, action: "SELL" } }),
      ]);
      const soldUnits = sellTrades.reduce(
        (total, item) => total.plus(item.units.toString()),
        new Decimal(0)
      );
      const otherBuys = buyTrades.filter((item) => item.id !== trade!.id);
      const otherUnits = otherBuys.reduce(
        (total, item) => total.plus(item.units.toString()),
        new Decimal(0)
      );
      const otherCost = otherBuys.reduce(
        (total, item) => total.plus(new Decimal(item.units.toString()).mul(item.price.toString())),
        new Decimal(0)
      );
      const targetBuyUnits = newUnits.plus(soldUnits);
      const reconciledTradeUnits = targetBuyUnits.minus(otherUnits);
      if (!reconciledTradeUnits.greaterThan(0)) {
        return fail("This total cannot be reconciled from the selected purchase history. Add or remove quantities through a transaction instead.", 400);
      }
      const reconciledTradeCost = targetBuyUnits.mul(newPrice).minus(otherCost);
      const reconciledTradePrice = reconciledTradeCost.div(reconciledTradeUnits);
      if (!reconciledTradePrice.greaterThan(0) || !reconciledTradePrice.isFinite()) {
        return fail("This average price cannot be reconciled from the selected purchase history.", 400);
      }
      newUnits = reconciledTradeUnits;
      newPrice = reconciledTradePrice;
    }
    const newAmount = newUnits.mul(newPrice);

    // Recalculate holding totals as if the selected purchase lot were updated.
    const allTrades = await prisma.trade.findMany({
      where: { holdingId, action: { in: ["BUY", "SIP_BUY"] } },
    });
    let totalBuyUnits = new Decimal(0);
    let totalCost = new Decimal(0);
    for (const t of allTrades) {
      const isEditedTrade = t.id === trade.id;
      const u = isEditedTrade ? newUnits : new Decimal(t.units.toString());
      const p = isEditedTrade ? newPrice : new Decimal(t.price.toString());
      totalBuyUnits = totalBuyUnits.plus(u);
      totalCost = totalCost.plus(u.mul(p));
    }
    // Subtract sold units
    const sellTrades = await prisma.trade.findMany({
      where: { holdingId, action: "SELL" },
    });
    let soldUnits = new Decimal(0);
    for (const t of sellTrades) {
      soldUnits = soldUnits.plus(new Decimal(t.units.toString()));
    }
    const currentUnits = totalBuyUnits.minus(soldUnits);
    const avgBuyPrice = totalBuyUnits.isZero() ? new Decimal(0) : totalCost.div(totalBuyUnits);

    // Work out the linked ledger adjustment before writing so all three
    // records can be committed atomically.
    let nextTransactionAmount: Decimal | null = null;
    if (trade.transactionId) {
      const diff = newAmount.minus(oldAmount);
      if (!diff.isZero()) {
        const txn = await prisma.transaction.findUnique({ where: { id: trade.transactionId } });
        if (txn) {
          const newTxnAmount = new Decimal(txn.amount.toString()).plus(diff);
          if (newTxnAmount.greaterThan(0)) {
            nextTransactionAmount = newTxnAmount;
            if (diff.greaterThan(0)) await assertAvailableBalance(txn.accountId, diff);
          }
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.trade.update({
        where: { id: trade!.id },
        data: {
          units: newUnits.toFixed(6),
          price: newPrice.toFixed(4),
          amount: newAmount.toFixed(2),
          netAmount: newAmount.toFixed(2),
        },
      });
      await tx.holding.update({
        where: { id: holdingId },
        data: {
          units: currentUnits.toFixed(6),
          avgBuyPrice: avgBuyPrice.toFixed(4),
          principalAmount: isAmountOnly ? currentUnits.mul(avgBuyPrice).toFixed(2) : undefined,
        },
      });
      if (trade!.transactionId && nextTransactionAmount) {
        await tx.transaction.update({
          where: { id: trade!.transactionId },
          data: { amount: nextTransactionAmount.toFixed(2) },
        });
      }
    });

    if (isAmountOnly) {
      await syncHoldingInterestRule(holdingId, trade.occurredAt);
    }

    return ok({ updated: true });
  } catch (e) {
    return handleError(e);
  }
}
