/** What is left of a loan, month by month, at a fixed payment. */
export interface LoanPlan {
  /** One entry per payment still to make. */
  payments: Array<{ interest: number; principal: number }>;
  totalInterest: number;
}

/** Past this a plan says nothing useful. */
const MAX_MONTHS = 600;

/**
 * Yearly rate (percent) that turns `principal` into `months` payments of
 * `payment`. Null when the numbers don't describe a normal loan.
 */
export function inferLoanRate(principal: number, months: number, payment: number): number | null {
  if (!(principal > 0) || !(months >= 1) || !(payment > 0)) return null;
  if (payment * months <= principal * 1.001) return null;
  const emi = (r: number) => (principal * r) / (1 - (1 + r) ** -months);
  let lo = 1e-7;
  let hi = 0.05;
  if (emi(hi) < payment) return null;
  for (let i = 0; i < 80; i += 1) {
    const mid = (lo + hi) / 2;
    if (emi(mid) > payment) hi = mid;
    else lo = mid;
  }
  const yearly = Math.round(lo * 12 * 100 * 100) / 100;
  return yearly >= 0.1 && yearly <= 40 ? yearly : null;
}

/** Null when the payment never clears the loan (it doesn't cover the interest). */
export function planLoan(balance: number, payment: number, yearlyRate: number): LoanPlan | null {
  if (!(balance > 0) || !(payment > 0)) return null;
  const monthly = Math.max(0, yearlyRate) / 1200;
  const payments: LoanPlan["payments"] = [];
  let left = balance;
  let totalInterest = 0;
  while (left > 0.005) {
    const interest = left * monthly;
    if (payment <= interest || payments.length >= MAX_MONTHS) return null;
    const principal = Math.min(left, payment - interest);
    payments.push({ interest, principal });
    totalInterest += interest;
    left -= principal;
  }
  return { payments, totalInterest };
}

/** A round step for "pay extra" amounts, sized to the payment whatever the currency. */
export function extraStep(payment: number): number {
  if (!(payment > 0)) return 1;
  const raw = payment / 40;
  const power = 10 ** Math.floor(Math.log10(raw));
  const lead = raw / power;
  return Math.max(1, (lead < 1.5 ? 1 : lead < 3.5 ? 2 : lead < 7.5 ? 5 : 10) * power);
}
