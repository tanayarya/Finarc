import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { createTransaction } from "@/lib/services/transactions";
import { serialize } from "@/lib/serialize";
import { applyTxnToBalance } from "@/lib/finance/balances";
import { toMoney } from "@/lib/money";
import { loadRefs, withRefs } from "@/lib/services/record-refs";
import { readDueLinks } from "@/lib/finance/due-links";
import { TransactionType, type Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

/** Most rows `view=summary` returns: enough for decades of everyday use. */
const SUMMARY_TAKE = 20_000;

/** What totals and charts need from a transaction, a fraction of the full row. */
const SUMMARY_SELECT = {
  id: true,
  type: true,
  amount: true,
  occurredAt: true,
  accountId: true,
  fromAccountId: true,
  toAccountId: true,
  categoryId: true,
} satisfies Prisma.TransactionSelect;

export async function GET(req: NextRequest) {
  try {
    const params = req.nextUrl.searchParams;
    const type = params.get("type");
    const accountId = params.get("accountId");
    const categoryId = params.get("categoryId");
    const from = params.get("from");
    const to = params.get("to");
    const search = params.get("search");
    const take = Math.min(parseInt(params.get("take") ?? "100", 10), 500);
    const skip = parseInt(params.get("skip") ?? "0", 10);

    const where: Prisma.TransactionWhereInput = {};
    if (type && Object.values(TransactionType).includes(type as TransactionType)) {
      where.type = type as TransactionType;
    }
    if (accountId)
      where.OR = [
        { accountId },
        { fromAccountId: accountId },
        { toAccountId: accountId },
      ];
    if (categoryId) where.categoryId = categoryId;
    if (from || to)
      where.occurredAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    if (search) {
      const term = search.trim();
      if (term) {
        const or: Prisma.TransactionWhereInput[] = [
          { description: { contains: term, mode: "insensitive" } },
          { category: { name: { contains: term, mode: "insensitive" } } },
        ];
        const normalizedAmount = term.replace(/[₹,\s]/g, "");
        if (/^-?\d+(\.\d{1,2})?$/.test(normalizedAmount)) {
          or.push({ amount: normalizedAmount });
        }
        where.AND = [
          ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
          { OR: or },
        ];
      }
    }

    // Totals and charts read every match at once, so they get slim rows and no paging.
    if (params.get("view") === "summary") {
      const [items, refs, trades, dueLinks] = await Promise.all([
        prisma.transaction.findMany({
          where,
          orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
          take: SUMMARY_TAKE,
          select: SUMMARY_SELECT,
        }),
        loadRefs(),
        prisma.trade.findMany({ where: { transaction: where }, select: { id: true, transactionId: true } }),
        readDueLinks(),
      ]);
      const total = items.length < SUMMARY_TAKE ? items.length : await prisma.transaction.count({ where });
      const tradeByTxn = new Map(trades.map((t) => [t.transactionId, { id: t.id }]));
      const named = (id: string | null) => {
        const account = id ? refs.accounts.get(id) : null;
        return account ? { id: account.id, name: account.name, type: account.type } : null;
      };
      const rows = items.map((t) => {
        const category = t.categoryId ? refs.categories.get(t.categoryId) : null;
        return {
          id: t.id,
          type: t.type,
          amount: t.amount.toFixed(2),
          occurredAt: t.occurredAt,
          account: named(t.accountId),
          fromAccount: named(t.fromAccountId),
          toAccount: named(t.toAccountId),
          category: category ? { id: category.id, name: category.name, color: category.color } : null,
          trade: tradeByTxn.get(t.id) ?? null,
          dueId: dueLinks.get(t.id) ?? null,
        };
      });
      return ok({ items: rows, total });
    }

    const [page, total, refs, dueLinks] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take,
        skip,
        include: { trade: { include: { holding: true } } },
      }),
      prisma.transaction.count({ where }),
      loadRefs(),
      // Marks money lent or borrowed so lists can keep it out of spending and income.
      readDueLinks(),
    ]);

    const items = page.map((t) => withRefs(t, refs));

    // Compute running balance when filtering by a single account
    let runningBalances: Record<string, string> | null = null;
    if (accountId && items.length > 0) {
      const acct = refs.accounts.get(accountId);
      if (acct) {
        // Get all transactions for this account up to the latest in our page
        const allTxns = await prisma.transaction.findMany({
          where: {
            OR: [{ accountId }, { fromAccountId: accountId }, { toAccountId: accountId }],
            occurredAt: { lte: items[0].occurredAt },
          },
          orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
          select: { id: true, type: true, amount: true, accountId: true, fromAccountId: true, toAccountId: true },
        });
        let bal = toMoney(acct.openingBalance);
        const onPage = new Set(items.map((t) => t.id));
        const balMap: Record<string, string> = {};
        for (const t of allTxns) {
          bal = applyTxnToBalance(acct, bal, t);
          if (onPage.has(t.id)) balMap[t.id] = bal.toFixed(2);
        }
        runningBalances = balMap;
      }
    }

    const rows = serialize(items).map((item) => ({ ...item, dueId: dueLinks.get(item.id) ?? null }));

    return ok({ items: rows, total, take, skip, runningBalances });
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const txn = await createTransaction(body);
    return ok(serialize(txn), 201);
  } catch (e) {
    return handleError(e);
  }
}
