import { CreditCard, Landmark, PiggyBank, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { addMonths, differenceInCalendarDays, getDaysInMonth, setDate, startOfDay } from "date-fns";
import type { Tint } from "@/components/kit/widget";
import type { AccountWithBalance } from "@/hooks/use-data";

export type AccountType = AccountWithBalance["type"];

export const ACCOUNT_TYPES: AccountType[] = ["SAVINGS", "CASH", "INVESTMENT", "CREDIT", "LOAN"];

export const ACCOUNT_META: Record<
  AccountType,
  { label: string; plural: string; Icon: LucideIcon; asset: boolean; tint: Tint; color: string }
> = {
  SAVINGS: {
    label: "Savings",
    plural: "Savings",
    Icon: PiggyBank,
    asset: true,
    tint: "brand",
    color: "hsl(var(--viz-1))",
  },
  CASH: { label: "Cash", plural: "Cash", Icon: Wallet, asset: true, tint: "amber", color: "hsl(var(--viz-4))" },
  INVESTMENT: {
    label: "Investment",
    plural: "Investments",
    Icon: TrendingUp,
    asset: true,
    tint: "teal",
    color: "hsl(var(--viz-5))",
  },
  CREDIT: {
    label: "Credit card",
    plural: "Credit cards",
    Icon: CreditCard,
    asset: false,
    tint: "violet",
    color: "hsl(var(--viz-2))",
  },
  LOAN: { label: "Loan", plural: "Loans", Icon: Landmark, asset: false, tint: "sky", color: "hsl(var(--viz-6))" },
};

/** Green under half the limit, amber to 80%, red beyond. */
export function utilizationColor(util: number) {
  if (util >= 0.8) return "hsl(var(--negative-fill))";
  if (util >= 0.5) return "hsl(var(--caution-fill))";
  return "hsl(var(--positive-fill))";
}

/** The next calendar date that falls on `day` (clamped to short months). */
export function nextDayOfMonth(day: number, from = new Date()) {
  const today = startOfDay(from);
  const inMonth = (base: Date) => setDate(base, Math.min(day, getDaysInMonth(base)));
  let date = inMonth(today);
  if (date < today) date = inMonth(addMonths(today, 1));
  return { date, days: differenceInCalendarDays(date, today) };
}
