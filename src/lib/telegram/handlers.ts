import type { AccountType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { computeAccountBalance } from "@/lib/finance/balances";
import { computeCreditStatementPaymentAmount } from "@/lib/finance/credit-cards";
import { createTransaction } from "@/lib/services/transactions";
import { createDue, settleDue } from "@/lib/services/dues";
import { getAppSettings } from "@/lib/services/settings";
import {
  matchByName,
  parseAddCommand,
  splitCategory,
} from "@/lib/telegram/add-command";
import { formatMoney, sendMessage } from "@/lib/telegram/api";
import { replyAdded } from "@/lib/telegram/entries";
import {
  PAYCARD_USAGE,
  parseDue,
  parsePayCard,
  parseTransfer,
  type DueCommandName,
} from "@/lib/telegram/money-commands";

/**
 * Bot commands that record money without AI: /add, /transfer, /paycard and
 * the dues commands. All of them save through the app's own services, so the
 * same account rules apply as in the app.
 */

type Ctx = { botToken: string; chatId: string };
type AccountRow = { id: string; name: string; type: AccountType };

const reply = (ctx: Ctx, text: string) =>
  sendMessage(ctx.botToken, ctx.chatId, text);
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "unknown error";

function activeAccounts() {
  return prisma.account.findMany({
    where: { archived: false },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, type: true },
  });
}

/**
 * The account a command names (or the default account when it names none).
 * Returns an error message the user can act on when nothing fits.
 */
function pickAccount(
  accounts: AccountRow[],
  query: string | null,
  fallbackId: string | null,
  example: string,
): { account: AccountRow } | { error: string } {
  if (!query) {
    const fallback = accounts.find((a) => a.id === fallbackId);
    if (fallback) return { account: fallback };
    return {
      error: `Say which account, e.g. "${example}", or set a default account in Settings.`,
    };
  }
  const { match, ambiguous } = matchByName(accounts, query);
  if (match) return { account: match };
  if (ambiguous.length)
    return {
      error: `"${query}" matches ${ambiguous.map((a) => a.name).join(", ")}. Add a bit more of the name.`,
    };
  return {
    error: accounts.length
      ? `No account matches "${query}". Accounts you can use here: ${accounts.map((a) => a.name).join(", ")}`
      : "No account can be used for this. Add one in the app.",
  };
}

/* ── /add ──────────────────────────────────────────────────────────────── */

/**
 * `/add 450 food [description] [from <account>] [yesterday]` — records an expense
 * (or income with "/add income …") straight away, matching the category and
 * account by name. Falls back to the default account and the catch-all category.
 */
export async function handleAdd(ctx: Ctx, text: string) {
  const parsed = parseAddCommand(text);
  if ("error" in parsed) return reply(ctx, parsed.error);

  const [settings, accounts, categories] = await Promise.all([
    getAppSettings(),
    activeAccounts(),
    prisma.category.findMany({
      where: {
        archived: false,
        kind: parsed.type === "INCOME" ? "INCOME" : "EXPENSE",
      },
      select: { id: true, name: true },
    }),
  ]);
  const allowed = accounts.filter((a) =>
    parsed.type === "INCOME"
      ? a.type !== "LOAN"
      : a.type === "SAVINGS" || a.type === "CASH" || a.type === "CREDIT",
  );
  const picked = pickAccount(
    allowed,
    parsed.accountQuery,
    settings.defaultAccountId,
    `/add ${parsed.amount} food from ${allowed[0]?.name ?? "HDFC"}`,
  );
  if ("error" in picked) return reply(ctx, picked.error);

  const { category, description } = splitCategory(categories, parsed.words);
  let created;
  try {
    created = await createTransaction({
      type: parsed.type,
      amount: parsed.amount.toFixed(2),
      occurredAt: new Date(Date.now() - parsed.daysAgo * 86_400_000),
      description: (description || category?.name || "").slice(0, 200) || null,
      accountId: picked.account.id,
      // Expenses without a match get the catch-all category inside createTransaction.
      categoryId: category?.id ?? null,
    });
  } catch (e) {
    return reply(ctx, `Couldn't add that: ${errorText(e)}`);
  }

  const hint =
    !category &&
    parsed.words.length &&
    parsed.type === "EXPENSE" &&
    created.categoryId
      ? `(No category named "${parsed.words[0]}". Tap Change category to pick one.)`
      : undefined;
  await replyAdded(
    ctx.botToken,
    ctx.chatId,
    created.id,
    settings.currency,
    hint,
  );
}

/* ── /transfer ─────────────────────────────────────────────────────────── */

export async function handleTransfer(ctx: Ctx, args: string[]) {
  const parsed = parseTransfer(args);
  if ("error" in parsed) return reply(ctx, parsed.error);
  const [settings, accounts] = await Promise.all([
    getAppSettings(),
    activeAccounts(),
  ]);

  const from = pickAccount(
    accounts.filter((a) => a.type !== "LOAN"),
    parsed.fromQuery,
    null,
    "",
  );
  if ("error" in from) return reply(ctx, from.error);
  const to = pickAccount(
    accounts.filter((a) => a.id !== from.account.id),
    parsed.toQuery,
    null,
    "",
  );
  if ("error" in to) return reply(ctx, to.error);

  // Money into a card or a loan pays it off; the app records those as their own types.
  const type =
    to.account.type === "CREDIT"
      ? "CREDIT_PAYMENT"
      : to.account.type === "LOAN"
        ? "LOAN_PAYMENT"
        : "TRANSFER";
  try {
    const created = await createTransaction({
      type,
      amount: parsed.amount.toFixed(2),
      occurredAt: new Date(),
      fromAccountId: from.account.id,
      toAccountId: to.account.id,
    });
    await replyAdded(ctx.botToken, ctx.chatId, created.id, settings.currency);
  } catch (e) {
    await reply(ctx, `Couldn't move that: ${errorText(e)}`);
  }
}

/* ── /paycard ──────────────────────────────────────────────────────────── */

export async function handlePayCard(ctx: Ctx, args: string[]) {
  const parsed = parsePayCard(args);
  if ("error" in parsed) return reply(ctx, parsed.error);
  const [settings, accounts] = await Promise.all([
    getAppSettings(),
    activeAccounts(),
  ]);
  const money = (v: { toString(): string } | number) =>
    formatMoney(v, settings.currency);

  const cards = accounts.filter((a) => a.type === "CREDIT");
  if (!cards.length)
    return reply(ctx, "No credit cards yet. Add one in the app.");
  let card: AccountRow;
  if (!parsed.cardQuery) {
    if (cards.length > 1)
      return reply(
        ctx,
        `Which card? ${cards.map((c) => c.name).join(", ")}\n\n${PAYCARD_USAGE}`,
      );
    card = cards[0];
  } else {
    const picked = pickAccount(cards, parsed.cardQuery, null, "");
    if ("error" in picked) return reply(ctx, picked.error);
    card = picked.account;
  }

  const sources = accounts.filter(
    (a) => a.type === "SAVINGS" || a.type === "CASH",
  );
  const from = pickAccount(
    sources,
    parsed.fromQuery,
    settings.defaultAccountId,
    `/paycard ${card.name} from ${sources[0]?.name ?? "HDFC"}`,
  );
  if ("error" in from) return reply(ctx, from.error);

  let amount = parsed.amount;
  if (amount === null) {
    const statementDue = await computeCreditStatementPaymentAmount(card.id);
    if (statementDue.lte(0)) {
      const owed = await computeAccountBalance(card.id);
      return reply(
        ctx,
        `Nothing left to pay on ${card.name}'s last statement.` +
          (owed.gt(0)
            ? `\nOwed now (not billed yet): ${money(owed)}. Send "/paycard ${owed.toFixed(0)} ${card.name}" to pay it early.`
            : ""),
      );
    }
    amount = statementDue.toNumber();
  }

  try {
    const created = await createTransaction({
      type: "CREDIT_PAYMENT",
      amount: amount.toFixed(2),
      occurredAt: new Date(),
      description: `${card.name} bill`,
      fromAccountId: from.account.id,
      toAccountId: card.id,
    });
    const left = await computeAccountBalance(card.id);
    await replyAdded(
      ctx.botToken,
      ctx.chatId,
      created.id,
      settings.currency,
      left.gt(0)
        ? `Still owed on ${card.name}: ${money(left)}`
        : `${card.name} is fully paid.`,
    );
  } catch (e) {
    await reply(ctx, `Couldn't pay that: ${errorText(e)}`);
  }
}

/* ── /lent, /got, /borrowed, /repaid ──────────────────────────────────── */

export async function handleDue(
  ctx: Ctx,
  name: DueCommandName,
  args: string[],
) {
  const parsed = parseDue(name, args);
  if ("error" in parsed) return reply(ctx, parsed.error);
  const settings = await getAppSettings();
  const money = (v: { toString(): string } | number) =>
    formatMoney(v, settings.currency);

  if (name === "lent" || name === "borrowed") {
    const accounts = (await activeAccounts()).filter(
      (a) => a.type === "SAVINGS" || a.type === "CASH",
    );
    const example =
      name === "lent"
        ? `/lent ${parsed.amount} to ${parsed.person} from ${accounts[0]?.name ?? "HDFC"}`
        : `/borrowed ${parsed.amount} from ${parsed.person} in ${accounts[0]?.name ?? "HDFC"}`;
    const picked = pickAccount(
      accounts,
      parsed.accountQuery,
      settings.defaultAccountId,
      example,
    );
    if ("error" in picked) return reply(ctx, picked.error);
    try {
      const { due, transactionId } = await createDue({
        type: name === "lent" ? "RECEIVABLE" : "PAYABLE",
        personName: parsed.person,
        amount: parsed.amount!.toFixed(2),
        description: parsed.note?.slice(0, 200) ?? null,
        accountId: picked.account.id,
        createTransaction: true,
      });
      const extra =
        name === "lent"
          ? `${due.personName} owes you ${money(due.amount)}. When it comes back: /got ${parsed.amount} from ${due.personName}`
          : `You owe ${due.personName} ${money(due.amount)}. When you pay it back: /repaid ${parsed.amount} to ${due.personName}`;
      await replyAdded(
        ctx.botToken,
        ctx.chatId,
        transactionId!,
        settings.currency,
        extra,
        {
          id: due.id,
          kind: "create",
          amount: due.amount.toString(),
        },
      );
    } catch (e) {
      await reply(ctx, `Couldn't add that: ${errorText(e)}`);
    }
    return;
  }

  // /got and /repaid settle an open due with that person, oldest first.
  const type = name === "got" ? "RECEIVABLE" : "PAYABLE";
  const open = await prisma.due.findMany({
    where: { type, status: { in: ["PENDING", "PARTIAL"] } },
    orderBy: { createdAt: "asc" },
  });
  const people = Array.from(
    new Map(
      open.map((d) => [d.personName.toLowerCase(), { name: d.personName }]),
    ).values(),
  );
  const { match, ambiguous } = matchByName(people, parsed.person);
  if (!match) {
    if (ambiguous.length)
      return reply(
        ctx,
        `"${parsed.person}" matches ${ambiguous.map((p) => p.name).join(", ")}. Add a bit more of the name.`,
      );
    return reply(
      ctx,
      name === "got"
        ? `${parsed.person} doesn't owe you anything.` +
            (people.length
              ? ` People who do: ${people.map((p) => p.name).join(", ")}.`
              : "") +
            `\nIf ${parsed.person} lent you money, use /borrowed ${parsed.amount ?? "500"} from ${parsed.person}.`
        : `You don't owe ${parsed.person} anything.` +
            (people.length
              ? ` You owe: ${people.map((p) => p.name).join(", ")}.`
              : ""),
    );
  }

  const due = open.find(
    (d) => d.personName.toLowerCase() === match.name.toLowerCase(),
  )!;
  const left = Number(due.amount) - Number(due.amountSettled);
  const amount = parsed.amount ?? left;
  if (amount > left + 0.004) {
    const others =
      open.filter(
        (d) => d.personName.toLowerCase() === match.name.toLowerCase(),
      ).length - 1;
    return reply(
      ctx,
      `${name === "got" ? `${due.personName} owes you` : `You owe ${due.personName}`} ${money(left)} on ${due.description ? `"${due.description}"` : "the oldest one"}. ` +
        `Send /${name} ${left} ${name === "got" ? "from" : "to"} ${due.personName}` +
        (others > 0
          ? `, then the rest for the other ${others === 1 ? "one" : `${others}`}.`
          : "."),
    );
  }

  try {
    const settled = await settleDue(due.id, amount.toFixed(2));
    const after =
      Number(settled!.due.amount) - Number(settled!.due.amountSettled);
    const extra =
      after > 0.004
        ? `${name === "got" ? `${due.personName} still owes you` : `You still owe ${due.personName}`} ${money(after)}.`
        : `Settled with ${due.personName}.`;
    await replyAdded(
      ctx.botToken,
      ctx.chatId,
      settled!.transactionId,
      settings.currency,
      extra,
      {
        id: due.id,
        kind: "settle",
        amount: amount.toFixed(2),
      },
    );
  } catch (e) {
    await reply(ctx, `Couldn't record that: ${errorText(e)}`);
  }
}
