import { prisma } from "@/lib/prisma";
import {
  deleteTransaction,
  moveTransactionToAccount,
  updateTransaction,
} from "@/lib/services/transactions";
import { setAppSetting } from "@/lib/services/settings";
import { unsettleDue } from "@/lib/services/dues";
import {
  UNDO_SETTING_KEY,
  findUndo,
  popUndo,
  pushUndo,
  readUndoStack,
  removeUndo,
  type UndoEntry,
} from "@/lib/telegram/undo";
import {
  answerCallback,
  editKeyboard,
  editMessage,
  formatDay,
  formatMoney,
  sendMessage,
  type InlineKeyboard,
} from "@/lib/telegram/api";

/**
 * Everything the bot adds goes through here: the reply describing it, the
 * buttons under that reply (Category, Account, Undo), and /undo.
 *
 * Only transactions on the bot's undo list (added by the bot in the last 24 h)
 * can be changed or removed from Telegram; anything else is left to the app.
 */

/* ── Undo list ─────────────────────────────────────────────────────────── */

async function readStack() {
  const raw = (
    await prisma.appSetting.findUnique({ where: { key: UNDO_SETTING_KEY } })
  )?.value;
  return readUndoStack(raw);
}

async function saveStack(stack: UndoEntry[]) {
  await setAppSetting(UNDO_SETTING_KEY, JSON.stringify(stack));
}

/** Records a transaction the bot just added so /undo and the buttons can act on it. */
export async function rememberForUndo(id: string, due?: UndoEntry["due"]) {
  try {
    await saveStack(pushUndo(await readStack(), id, Date.now(), due));
  } catch (e) {
    console.error("Telegram undo bookkeeping failed:", e);
  }
}

/* ── Describing a transaction ──────────────────────────────────────────── */

const include = {
  account: { select: { name: true } },
  fromAccount: { select: { name: true } },
  toAccount: { select: { name: true } },
  category: { select: { name: true } },
} as const;

type Loaded = NonNullable<Awaited<ReturnType<typeof loadTransaction>>>;

function loadTransaction(id: string) {
  return prisma.transaction.findUnique({ where: { id }, include });
}

/** Two or three lines: what it was, where, when, and the note. */
export function describe(
  txn: Loaded,
  currency: string,
  entry?: UndoEntry | null,
) {
  const amount = formatMoney(txn.amount, currency);
  const day = formatDay(txn.occurredAt);
  const note = txn.description ? `\n${txn.description}` : "";
  switch (txn.type) {
    case "INCOME":
    case "EXPENSE": {
      // Lending and repayments aren't income or spending; name them for what they are.
      const label = entry?.due
        ? entry.due.kind === "create"
          ? txn.type === "EXPENSE"
            ? "Lent"
            : "Borrowed"
          : txn.type === "INCOME"
            ? "Got back"
            : "Paid back"
        : txn.type === "INCOME"
          ? "Income"
          : "Expense";
      return (
        `${label} ${amount}\n` +
        [
          entry?.due ? null : (txn.category?.name ?? "No category"),
          txn.account?.name,
          day,
        ]
          .filter(Boolean)
          .join(" · ") +
        note
      );
    }
    case "TRANSFER":
      return `Transfer ${amount}\n${txn.fromAccount?.name} → ${txn.toAccount?.name} · ${day}${note}`;
    case "CREDIT_PAYMENT":
      return `Card payment ${amount}\n${txn.fromAccount?.name} → ${txn.toAccount?.name} · ${day}${note}`;
    case "LOAN_PAYMENT":
      return `Loan payment ${amount}\n${txn.fromAccount?.name} → ${txn.toAccount?.name} · ${day}${note}`;
  }
}

/** Income and expense the bot added (not lending/borrowing) can be re-filed from Telegram. */
function canRefile(txn: Loaded, entry: UndoEntry | null) {
  return (txn.type === "INCOME" || txn.type === "EXPENSE") && !entry?.due;
}

function mainKeyboard(txn: Loaded, entry: UndoEntry | null): InlineKeyboard {
  const undo = [{ text: "Undo", callback_data: `u:${txn.id}` }];
  if (!canRefile(txn, entry)) return [undo];
  return [
    [
      { text: "Change category", callback_data: `k:${txn.id}:0` },
      { text: "Change account", callback_data: `a:${txn.id}` },
    ],
    undo,
  ];
}

/**
 * Sends "Added …" for a transaction the bot just created, with its buttons.
 * `extra` is appended under the description (hints, balances and so on).
 */
export async function replyAdded(
  botToken: string,
  chatId: string,
  id: string,
  currency: string,
  extra?: string,
  due?: UndoEntry["due"],
) {
  await rememberForUndo(id, due);
  const txn = await loadTransaction(id);
  if (!txn) return;
  const entry = findUndo(await readStack(), id, Date.now());
  await sendMessage(
    botToken,
    chatId,
    `${added(describe(txn, currency, entry), entry)}${extra ? `\n${extra}` : ""}`,
    mainKeyboard(txn, entry),
  );
}

/** "Added expense ₹450 …", but "Lent ₹500 …" for dues, which read better on their own. */
function added(text: string, entry: UndoEntry | null) {
  return entry?.due ? text : `Added ${lowerFirst(text)}`;
}

function removed(text: string, entry: UndoEntry | null) {
  return entry?.due ? `Removed: ${text}` : `Removed ${lowerFirst(text)}`;
}

function lowerFirst(text: string) {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/* ── Removing ──────────────────────────────────────────────────────────── */

/** Deletes one bot entry, taking its due with it when it created or settled one. */
async function removeEntry(entry: UndoEntry) {
  if (entry.due?.kind === "create") {
    const due = await prisma.due.findUnique({ where: { id: entry.due.id } });
    if (due && Number(due.amountSettled) > 0) {
      throw new Error(
        `${due.personName} has already paid some of it back. Remove it in the app.`,
      );
    }
    await deleteTransaction(entry.id);
    if (due) await prisma.due.delete({ where: { id: due.id } });
    return;
  }
  await deleteTransaction(entry.id);
  if (entry.due?.kind === "settle")
    await unsettleDue(entry.due.id, entry.due.amount);
}

/**
 * `/undo` — deletes the newest transaction the bot added in the last 24 hours.
 * Entries already deleted in the app are skipped; nothing added in the app is touched.
 */
export async function handleUndoCommand(
  botToken: string,
  chatId: string,
  currency: string,
) {
  let stack = await readStack();
  const now = Date.now();
  let txn: Loaded | null = null;
  let entry: UndoEntry | null = null;
  for (;;) {
    const popped = popUndo(stack, now);
    stack = popped.rest;
    entry = popped.entry;
    if (!entry) break;
    txn = await loadTransaction(entry.id);
    if (txn) break;
  }

  if (!txn || !entry) {
    await saveStack(stack);
    await sendMessage(
      botToken,
      chatId,
      "Nothing to undo. /undo removes transactions this bot added in the last 24 hours.",
    );
    return;
  }

  try {
    await removeEntry(entry);
  } catch (e) {
    await sendMessage(
      botToken,
      chatId,
      `Couldn't undo that: ${e instanceof Error ? e.message : "unknown error"}`,
    );
    return;
  }
  await saveStack(stack);
  await sendMessage(
    botToken,
    chatId,
    removed(describe(txn, currency, entry), entry) +
      (stack.length ? `\nSend /undo again to remove the one before it.` : ""),
  );
}

/* ── Buttons ───────────────────────────────────────────────────────────── */

const PAGE = 8;

interface CallbackQuery {
  id: string;
  data?: string;
  message?: { message_id: number; chat: { id: number | string } };
}

export async function handleCallback(
  botToken: string,
  chatId: string,
  query: CallbackQuery,
  currency: string,
) {
  const messageId = query.message?.message_id;
  const [action, txnId, arg] = (query.data ?? "").split(":");
  if (!messageId || !txnId) {
    await answerCallback(botToken, query.id);
    return;
  }

  const now = Date.now();
  const stack = await readStack();
  const entry = findUndo(stack, txnId, now);
  const txn = await loadTransaction(txnId);
  if (!txn) {
    await answerCallback(botToken, query.id, "Already removed.");
    await editKeyboard(botToken, chatId, messageId, []);
    return;
  }
  if (!entry) {
    await answerCallback(
      botToken,
      query.id,
      "Only what the bot added in the last 24 hours can be changed here. Use the app.",
    );
    await editKeyboard(botToken, chatId, messageId, []);
    return;
  }

  const refresh = async (prefix: string) => {
    const fresh = (await loadTransaction(txnId))!;
    await editMessage(
      botToken,
      chatId,
      messageId,
      `${prefix} ${lowerFirst(describe(fresh, currency, entry))}`,
      mainKeyboard(fresh, entry),
    );
  };

  try {
    switch (action) {
      case "u": {
        await removeEntry(entry);
        await saveStack(removeUndo(stack, txnId, now));
        await editMessage(
          botToken,
          chatId,
          messageId,
          removed(describe(txn, currency, entry), entry),
        );
        await answerCallback(botToken, query.id, "Removed");
        return;
      }
      case "b": {
        await editKeyboard(
          botToken,
          chatId,
          messageId,
          mainKeyboard(txn, entry),
        );
        await answerCallback(botToken, query.id);
        return;
      }
      case "k": {
        if (!canRefile(txn, entry)) break;
        const categories = await prisma.category.findMany({
          where: {
            archived: false,
            kind: txn.type === "INCOME" ? "INCOME" : "EXPENSE",
          },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        });
        const page = Math.max(0, Number(arg) || 0);
        const slice = categories.slice(page * PAGE, page * PAGE + PAGE);
        const keyboard: InlineKeyboard = [];
        for (let i = 0; i < slice.length; i += 2) {
          keyboard.push(
            slice.slice(i, i + 2).map((c) => ({
              text: c.id === txn.categoryId ? `✓ ${c.name}` : c.name,
              callback_data: `sc:${txnId}:${c.id}`,
            })),
          );
        }
        const nav = [];
        if (page > 0)
          nav.push({
            text: "‹ Back a page",
            callback_data: `k:${txnId}:${page - 1}`,
          });
        if ((page + 1) * PAGE < categories.length)
          nav.push({ text: "More ›", callback_data: `k:${txnId}:${page + 1}` });
        if (nav.length) keyboard.push(nav);
        keyboard.push([{ text: "Cancel", callback_data: `b:${txnId}` }]);
        await editKeyboard(botToken, chatId, messageId, keyboard);
        await answerCallback(botToken, query.id);
        return;
      }
      case "a": {
        if (!canRefile(txn, entry)) break;
        const accounts = await prisma.account.findMany({
          where: {
            archived: false,
            type:
              txn.type === "INCOME"
                ? { not: "LOAN" }
                : { in: ["SAVINGS", "CASH", "CREDIT"] },
          },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true },
        });
        const keyboard: InlineKeyboard = [];
        for (let i = 0; i < accounts.length; i += 2) {
          keyboard.push(
            accounts.slice(i, i + 2).map((a) => ({
              text: a.id === txn.accountId ? `✓ ${a.name}` : a.name,
              callback_data: `sa:${txnId}:${a.id}`,
            })),
          );
        }
        keyboard.push([{ text: "Cancel", callback_data: `b:${txnId}` }]);
        await editKeyboard(botToken, chatId, messageId, keyboard);
        await answerCallback(botToken, query.id);
        return;
      }
      case "sc": {
        if (!canRefile(txn, entry) || !arg) break;
        const category = await prisma.category.findUnique({
          where: { id: arg },
        });
        const kind = txn.type === "INCOME" ? "INCOME" : "EXPENSE";
        if (!category || category.archived || category.kind !== kind) {
          await answerCallback(
            botToken,
            query.id,
            "That category isn't available any more.",
          );
          return;
        }
        await updateTransaction(txnId, { categoryId: category.id });
        await refresh("Updated");
        await answerCallback(botToken, query.id, `Moved to ${category.name}`);
        return;
      }
      case "sa": {
        if (!canRefile(txn, entry) || !arg) break;
        const moved = await moveTransactionToAccount(txnId, arg);
        await refresh("Updated");
        const name = (
          await prisma.account.findUnique({
            where: { id: moved.accountId! },
            select: { name: true },
          })
        )?.name;
        await answerCallback(
          botToken,
          query.id,
          name ? `Moved to ${name}` : "Updated",
        );
        return;
      }
    }
    await answerCallback(botToken, query.id);
  } catch (e) {
    await answerCallback(
      botToken,
      query.id,
      e instanceof Error ? e.message.slice(0, 190) : "Couldn't do that.",
    );
  }
}
