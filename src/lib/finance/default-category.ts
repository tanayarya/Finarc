import { prisma } from "@/lib/prisma";

/**
 * The house rule for expenses saved without a category: file them under the
 * existing catch-all ("Miscellaneous", or a close equivalent) rather than leaving
 * them blank. Never creates a category; if none of these exist it returns null.
 */
const CATCH_ALL_NAMES = ["miscellaneous", "misc", "other", "others", "general"];

export async function defaultExpenseCategoryId(): Promise<string | null> {
  const categories = await prisma.category.findMany({
    where: { kind: "EXPENSE", archived: false },
    select: { id: true, name: true },
  });
  for (const name of CATCH_ALL_NAMES) {
    const match = categories.find((c) => c.name.trim().toLowerCase() === name);
    if (match) return match.id;
  }
  return null;
}
