import { prisma } from "@/lib/prisma";

/**
 * Lending, borrowing and their repayments move money between you and another
 * person. They change account balances but are not income or spending, so every
 * income/expense total skips the transactions linked here.
 *
 * Links live in AppSetting (present in every database) as transactionId → dueId,
 * so no schema change is needed and a deployment can never break on a missing
 * column. A link whose transaction was deleted is simply ignored.
 */
const KEY = "dueTransactionLinks";

export type DueLinks = Map<string, string>;

export async function readDueLinks(): Promise<DueLinks> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
    if (!row?.value) return new Map();
    const parsed: unknown = JSON.parse(row.value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return new Map();
    return new Map(
      Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
  } catch {
    // Totals must never fail because of this list; worst case nothing is skipped.
    return new Map();
  }
}

export async function linkDueTransaction(transactionId: string, dueId: string) {
  const links = await readDueLinks();
  links.set(transactionId, dueId);
  const value = JSON.stringify(Object.fromEntries(links));
  await prisma.appSetting.upsert({ where: { key: KEY }, update: { value }, create: { key: KEY, value } });
}

/** True when the transaction is part of a loan to or from someone (see above). */
export function isDueMovement(links: DueLinks, transactionId: string) {
  return links.has(transactionId);
}
