import type { Account, Category } from "@prisma/client";
import type { DueLinks } from "@/lib/finance/due-links";
import { prisma } from "@/lib/prisma";

/**
 * Accounts and categories are few and nearly every row names some. Prisma reads
 * each relation in its own trip to the database, one after the other; this reads
 * both lists once, beside the rows, and joins them here.
 */
export async function loadRefs() {
  const [accounts, categories] = await Promise.all([prisma.account.findMany(), prisma.category.findMany()]);
  return {
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
  };
}

export type Refs = Awaited<ReturnType<typeof loadRefs>>;

/** Reads under way for the same request, handed on so they are made once. */
export interface SharedReads {
  refs: Promise<Refs>;
  dueLinks: Promise<DueLinks>;
}

const find = <T>(map: Map<string, T>, id: string | null): T | null => (id ? (map.get(id) ?? null) : null);

interface TransactionLinks {
  accountId: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  categoryId: string | null;
}

/** The row as `include: { category, account, fromAccount, toAccount }` would return it. */
export function withRefs<T extends TransactionLinks>(
  row: T,
  refs: Refs,
): T & { category: Category | null; account: Account | null; fromAccount: Account | null; toAccount: Account | null } {
  return {
    ...row,
    category: find(refs.categories, row.categoryId),
    account: find(refs.accounts, row.accountId),
    fromAccount: find(refs.accounts, row.fromAccountId),
    toAccount: find(refs.accounts, row.toAccountId),
  };
}
