import { addDays, addMonths } from "date-fns";

import { nextCreditDueDate, withBillingDay } from "@/lib/finance/credit-cards";
import { financeDayKey } from "@/lib/finance/dates";
import { typicalMonthly } from "@/lib/finance/typical-spend";

export interface SpendingRow {
  id: string;
  type: string;
  amount: { toString(): string };
  accountId: string | null;
  occurredAt: Date;
  recurringRuleId: string | null;
  trade: unknown;
}

export interface UsualBill {
  date: string;
  name: string;
  /** Negative: money going out. */
  amount: number;
  kind: "card";
  usual: true;
}

/** Average days in a month, for turning a daily pace into a monthly one. */
export const MONTH_DAYS = 30.4375;

/**
 * What usually goes out without being scheduled: everyday spending straight from
 * cash, and the card bills after the next one (that one is already known).
 */
export function usualSpending({
  rows,
  dueLinks,
  liquidIds,
  cards,
  firstTxn,
  today,
  horizonDays,
  now = new Date(),
}: {
  rows: SpendingRow[];
  /** Transactions that settle money owed to someone: not spending. */
  dueLinks: { has(id: string): boolean };
  liquidIds: Set<string>;
  cards: Array<{ id: string; name: string; dueDay: number | null }>;
  firstTxn: Date | null;
  today: Date;
  horizonDays: number;
  now?: Date;
}): { everydayMonthly: number; laterBills: UsualBill[] } {
  const everydayMonthly = typicalMonthly(
    rows
      .filter(
        (t) =>
          t.type === "EXPENSE" &&
          !t.trade &&
          !dueLinks.has(t.id) &&
          t.accountId !== null &&
          liquidIds.has(t.accountId) &&
          !t.recurringRuleId,
      )
      .map((t) => ({ occurredAt: t.occurredAt, amount: Number(t.amount) })),
    firstTxn,
    now,
  );

  const laterBills: UsualBill[] = [];
  const lastKey = financeDayKey(addDays(today, horizonDays - 1));
  for (const card of cards) {
    if (!card.dueDay) continue;
    const usual = typicalMonthly(
      rows
        .filter((t) => t.accountId === card.id && (t.type === "EXPENSE" || t.type === "INCOME") && !t.trade)
        .map((t) => ({ occurredAt: t.occurredAt, amount: Number(t.amount) * (t.type === "INCOME" ? -1 : 1) })),
      firstTxn,
      now,
    );
    if (usual <= 0) continue;
    const next = nextCreditDueDate(card.dueDay, today);
    for (let i = 1; i <= 3; i += 1) {
      const date = financeDayKey(withBillingDay(addMonths(next, i), card.dueDay));
      if (date > lastKey) break;
      laterBills.push({ date, name: card.name, amount: -Math.round(usual * 100) / 100, kind: "card", usual: true });
    }
  }
  return { everydayMonthly, laterBills };
}
