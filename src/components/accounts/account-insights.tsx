/**
 * Period summary returned by GET /api/accounts/[id] for savings and credit
 * accounts. The account detail page renders it (see ./account-detail.tsx).
 */
export interface AccountPeriodInsights {
  range: { kind: string; from: string; to: string; label: string };
  totalCredits: string;
  totalDebits: string;
  incomeReceived: string;
  interestCredited: string;
  cardSpend: string;
  paymentsReceived: string;
  refundsReceived: string;
  topCategories: Array<{ categoryId: string; name: string; color: string | null; amount: string }>;
  transactionCount: number;
}
