import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { financeDayKey, previousRange, rangeFromParams } from "@/lib/finance/dates";
import { categoryShares, flowSeries, flowsIn, loadFlows, summariseFlows } from "@/lib/finance/analytics";
import { computeNetWorth } from "@/lib/finance/balances";
import { computeBudgetProgress } from "@/lib/finance/budgets";
import { upcomingRecurring } from "@/lib/finance/recurring";
import { getPortfolioSummary } from "@/lib/services/investments";
import { pendingSavingsInterestReviews } from "@/lib/services/savings-interest";
import { pendingBondInterestReviews } from "@/lib/services/bond-interest";
import { dashboardReviewDismissMarker, getDismissedDashboardReviewMarkers } from "@/lib/services/dashboard-review-dismissals";
import { readDueLinks } from "@/lib/finance/due-links";
import { loadRefs, withRefs } from "@/lib/services/record-refs";
import { prisma } from "@/lib/prisma";
import { serialize } from "@/lib/serialize";
import { ZERO } from "@/lib/money";
import { daysUntilCreditDue, dueMonthRelation, nextCreditDueDate } from "@/lib/finance/credit-cards";
import { addDays, endOfDay } from "date-fns";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const range = rangeFromParams(sp);
    const prev = previousRange(range);
    const shared = { refs: loadRefs(), dueLinks: readDueLinks() };

    const [
      netWorth,
      { rows: flows, dueLinks },
      budgets,
      refs,
      recentTxns,
      upcoming,
      savingsInterestReviews,
      bondInterestReviews,
      dismissedReviewMarkers,
      portfolio,
      maturedHoldingsRaw,
    ] = await Promise.all([
      computeNetWorth(),
      // The earlier period ends where this one starts, so one read covers both.
      loadFlows({ from: prev.from, to: range.to }, shared),
      computeBudgetProgress(new Date(), shared),
      shared.refs,
      prisma.transaction.findMany({
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: 9,
      }),
      upcomingRecurring(new Date(), addDays(new Date(), 14)),
      pendingSavingsInterestReviews(),
      pendingBondInterestReviews(),
      getDismissedDashboardReviewMarkers(),
      // The value history is only drawn on the Investments page.
      getPortfolioSummary({ includeHistory: false }).catch(() => ({
        totalInvested: 0,
        totalCurrentValue: 0,
        totalPnl: 0,
        totalPnlPercent: 0,
        holdings: [],
      })),
      prisma.holding.findMany({
        where: {
          archived: false,
          maturityDate: { lte: endOfDay(new Date()) },
          OR: [
            { type: "BOND" },
            { type: "FIXED_DEPOSIT" },
            { assetClass: "RECURRING_DEPOSIT" },
          ],
        },
        orderBy: { maturityDate: "asc" },
        take: 5,
      }),
    ]);

    const rangeFlows = flowsIn(flows, range);
    const totals = summariseFlows(rangeFlows, dueLinks);
    const previousTotals = summariseFlows(flowsIn(flows, prev), dueLinks);

    // computeNetWorth already reads every ledger entry. Reuse that result instead
    // of scanning the full ledger a second time solely for this distribution.
    const accountDist = netWorth.byAccount
      .filter((account) =>
        (["SAVINGS", "CASH", "INVESTMENT"].includes(account.type) && account.balance.greaterThan(0)) ||
        (["CREDIT", "LOAN"].includes(account.type) && account.balance.isNegative())
      )
      .map((account) => ({
        accountId: account.accountId,
        name: account.name,
        type: account.type,
        amount: account.balance.abs().toNumber(),
      }));
    const accountDistributionTotal = accountDist.reduce((total, account) => total + account.amount, 0);
    const accountDistribution = accountDist
      .map((account) => ({
        ...account,
        amount: Math.round(account.amount * 100) / 100,
        share: accountDistributionTotal === 0 ? 0 : account.amount / accountDistributionTotal,
      }))
      .sort((a, b) => b.amount - a.amount);
    const maturedHoldings = maturedHoldingsRaw.filter((h) => {
      const marker = dashboardReviewDismissMarker("maturity", h.id, new Date());
      return !dismissedReviewMarkers.has(marker);
    });
    const visibleSavingsInterestReviews = savingsInterestReviews.filter((r) => {
      const marker = dashboardReviewDismissMarker("savingsInterest", `${r.accountId}:${financeDayKey(r.periodStart)}:${financeDayKey(r.periodEnd)}`, new Date());
      return !dismissedReviewMarkers.has(marker);
    });
    const visibleBondInterestReviews = bondInterestReviews.filter((r) => {
      const marker = dashboardReviewDismissMarker("bondInterest", `${r.holdingId}:${financeDayKey(r.periodStart)}:${financeDayKey(r.periodEnd)}`, new Date());
      return !dismissedReviewMarkers.has(marker);
    });
    const creditObligations = [...refs.accounts.values()]
      .filter((a) => !a.archived && (a.type === "CREDIT" || a.type === "LOAN"))
      .map((a) => {
        const rawBalance = netWorth.byAccount.find((b) => b.accountId === a.id)?.balance ?? ZERO;
        const dueBalance = rawBalance.isNegative() ? ZERO : rawBalance;
        return {
          id: a.id,
          name: a.name,
          type: a.type,
          statementDay: a.statementDay,
          dueDay: a.dueDay,
          dueDate: a.dueDay ? nextCreditDueDate(a.dueDay).toISOString() : null,
          daysUntilDue: a.dueDay ? daysUntilCreditDue(a.dueDay) : null,
          dueMonthRelation: dueMonthRelation(a.statementDay, a.dueDay),
          creditLimit: a.creditLimit?.toString() ?? null,
          balance: dueBalance.toFixed(2),
        };
      })
      .sort((a, b) => Number(b.balance) - Number(a.balance));

    // Net worth includes account balances + investment current values
    const investmentValue = portfolio.totalCurrentValue;
    const adjustedNetWorth = netWorth.netWorth.plus(investmentValue);
    const adjustedAssets = netWorth.totalAssets.plus(investmentValue);

    return ok({
      range: { kind: range.kind, from: range.from.toISOString(), to: range.to.toISOString(), label: range.label },
      summary: {
        totalAssets: adjustedAssets.toFixed(2),
        totalLiabilities: netWorth.totalLiabilities.toFixed(2),
        netWorth: adjustedNetWorth.toFixed(2),
        investmentValue: investmentValue.toFixed(2),
        income: totals.income.toFixed(2),
        expense: totals.expense.toFixed(2),
        net: totals.net.toFixed(2),
        savingsRate: totals.savingsRate,
        previousIncome: previousTotals.income.toFixed(2),
        previousExpense: previousTotals.expense.toFixed(2),
        previousNet: previousTotals.net.toFixed(2),
      },
      series: flowSeries(range, rangeFlows, dueLinks),
      categoryBreakdown: categoryShares(rangeFlows, dueLinks),
      accountDistribution,
      budgets: budgets.map((p) => ({
        id: p.budget.id,
        name: p.budget.name,
        category: { id: p.budget.category.id, name: p.budget.category.name, color: p.budget.category.color },
        allocated: p.allocated.toFixed(2),
        spent: p.spent.toFixed(2),
        remaining: p.remaining.toFixed(2),
        usage: p.usage,
        status: p.status,
        period: p.budget.period,
      })),
      creditObligations,
      recentTransactions: serialize(recentTxns.map((t) => withRefs(t, refs))),
      upcomingRecurring: upcoming.map((u) => ({
        ruleId: u.rule.id,
        name: u.rule.name,
        type: u.rule.type,
        amount: u.rule.amount.toString(),
        date: u.date.toISOString(),
      })),
      portfolio: {
        totalInvested: portfolio.totalInvested,
        totalCurrentValue: portfolio.totalCurrentValue,
        totalPnl: portfolio.totalPnl,
        totalPnlPercent: portfolio.totalPnlPercent,
        holdingsCount: portfolio.holdings.length,
        byType: portfolio.holdings.reduce<Record<string, number>>((acc, h) => {
          acc[h.type] = (acc[h.type] ?? 0) + h.currentValue;
          return acc;
        }, {}),
        investedByType: portfolio.holdings.reduce<Record<string, number>>((acc, h) => {
          acc[h.type] = (acc[h.type] ?? 0) + h.invested;
          return acc;
        }, {}),
      },
      maturedHoldings: maturedHoldings.map((h) => {
        const principal = h.principalAmount
          ? Number(h.principalAmount)
          : Number(h.units) * Number(h.avgBuyPrice);
        return {
          id: h.id,
          name: h.name,
          assetClass: h.assetClass,
          type: h.type,
          accountName: refs.accounts.get(h.accountId)?.name ?? "",
          maturityDate: h.maturityDate?.toISOString() ?? null,
          principal,
          interestFreq: h.interestFreq,
          dismissMarker: dashboardReviewDismissMarker("maturity", h.id, new Date()),
        };
      }),
      savingsInterestReviews: visibleSavingsInterestReviews.map((r) => ({
        accountId: r.accountId,
        accountName: r.accountName,
        frequency: r.frequency,
        rate: r.rate,
        periodStart: r.periodStart.toISOString(),
        periodEnd: r.periodEnd.toISOString(),
        dueDate: r.dueDate.toISOString(),
        amount: r.amount.toFixed(2),
        dismissMarker: dashboardReviewDismissMarker("savingsInterest", `${r.accountId}:${financeDayKey(r.periodStart)}:${financeDayKey(r.periodEnd)}`, new Date()),
      })),
      bondInterestReviews: visibleBondInterestReviews.map((r) => ({
        holdingId: r.holdingId,
        name: r.name,
        accountId: r.accountId,
        accountName: r.accountName,
        periodStart: r.periodStart.toISOString(),
        periodEnd: r.periodEnd.toISOString(),
        dueDate: r.dueDate.toISOString(),
        principal: r.principal.toFixed(2),
        rate: r.rate.toString(),
        tdsRate: r.tdsRate.toString(),
        grossInterest: r.grossInterest.toFixed(2),
        tdsAmount: r.tdsAmount.toFixed(2),
        netAmount: r.netAmount.toFixed(2),
        dismissMarker: dashboardReviewDismissMarker("bondInterest", `${r.holdingId}:${financeDayKey(r.periodStart)}:${financeDayKey(r.periodEnd)}`, new Date()),
      })),
    });
  } catch (e) {
    return handleError(e);
  }
}
