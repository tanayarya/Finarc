import { eachFinanceMonth, financeMonthKey, financeMonthRange } from "@/lib/finance/dates";
import { readDueLinks } from "@/lib/finance/due-links";
import { prisma } from "@/lib/prisma";

export interface CategoryTrend {
  /** Full months, oldest first ("YYYY-MM"). The current month is left out: it isn't over. */
  months: string[];
  categories: Array<{ id: string; name: string; color: string | null; values: number[] }>;
}

/** Spending per category for each of the last 12 full months, counted like the category breakdown. */
export async function buildCategoryTrend(now = new Date()): Promise<CategoryTrend> {
  const [year, month] = financeMonthKey(now).split("-").map(Number);
  const { from } = financeMonthRange(year, month - 13);
  const { to } = financeMonthRange(year, month - 2);

  const [txns, names, dueLinks] = await Promise.all([
    prisma.transaction.findMany({
      where: { type: "EXPENSE", occurredAt: { gte: from, lte: to }, categoryId: { not: null }, trade: null },
      select: {
        id: true,
        amount: true,
        occurredAt: true,
        categoryId: true,
      },
    }),
    prisma.category.findMany({ select: { id: true, name: true, color: true } }),
    readDueLinks(),
  ]);

  const months = eachFinanceMonth(from, to).map(financeMonthKey);
  const position = new Map(months.map((key, i) => [key, i]));
  const nameOf = new Map(names.map((c) => [c.id, c]));
  const categories = new Map<string, CategoryTrend["categories"][number]>();
  for (const t of txns) {
    const at = position.get(financeMonthKey(t.occurredAt));
    const category = t.categoryId ? nameOf.get(t.categoryId) : undefined;
    if (!t.categoryId || !category || at === undefined || dueLinks.has(t.id)) continue;
    const row = categories.get(t.categoryId) ?? {
      id: t.categoryId,
      name: category.name,
      color: category.color,
      values: months.map(() => 0),
    };
    row.values[at] += Number(t.amount);
    categories.set(t.categoryId, row);
  }

  // Months before the first recorded expense say nothing; don't draw them as zero.
  const rows = [...categories.values()];
  const first = months.findIndex((_, i) => rows.some((r) => r.values[i] > 0));
  const start = first === -1 ? months.length : first;
  return {
    months: months.slice(start),
    categories: rows.map((r) => ({ ...r, values: r.values.slice(start).map((v) => Math.round(v * 100) / 100) })),
  };
}
