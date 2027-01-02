import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasValidTelegramWebhookSecret } from "@/lib/machine-auth";
import { createTransaction } from "@/lib/services/transactions";
import { cloudChat, cloudModel, getAISettings } from "@/lib/services/ai";
import { askAssistant, isReady } from "@/lib/services/assistant";
import { getAppSettings } from "@/lib/services/settings";
import { matchByName } from "@/lib/telegram/add-command";
import { downloadFile, sendMessage } from "@/lib/telegram/api";
import { handleCallback, handleUndoCommand, replyAdded } from "@/lib/telegram/entries";
import { handleAdd, handleDue, handlePayCard, handleTransfer } from "@/lib/telegram/handlers";
import { firstTime, forget, recall, remember } from "@/lib/telegram/memory";
import { DUE_USAGE, TRANSFER_USAGE, splitCommand } from "@/lib/telegram/money-commands";
import { balanceReport, budgetReport, cardReport, duesReport, monthReport, todayReport, weekReport } from "@/lib/telegram/reports";

export const dynamic = "force-dynamic";
/** Seconds. The assistant may need a few lookups. */
export const maxDuration = 60;

const APP_TIME_ZONE = "Asia/Kolkata";
const sendReply = sendMessage;

const HELP_TEXT =
  "Finarc Bot\n\n" +
  "Add (no AI needed):\n" +
  "  /add 450 food\n" +
  "  /add 1200 fuel from HDFC\n" +
  "  /add income 5000 freelance\n" +
  "  /transfer 5000 HDFC to Cash\n" +
  "  /paycard Amex  (pays the last statement)\n" +
  "  /lent 500 to Ravi · /got 500 from Ravi\n" +
  "  /borrowed 2000 from Asha · /repaid 2000 to Asha\n" +
  "  /undo  (removes the last one the bot added)\n" +
  "Every reply has buttons to change the category or account, or undo.\n\n" +
  "Check (no AI needed):\n" +
  "  /today · /week · /month\n" +
  "  /balance  or  /balance HDFC\n" +
  "  /card  or  /card Amex\n" +
  "  /budget · /dues\n\n" +
  "With an OpenAI or Gemini key (Settings → AI):\n" +
  "  Spent 500 on Amazon from HDFC\n" +
  "  Send a photo of a bill (add \"from HDFC\" as the caption to pick the account)\n" +
  "  How much did I spend this month?\n" +
  "  And last month?\n" +
  "  Make it 300 (right after recording something)\n" +
  "  /new  (forget what we said and start fresh)";

/**
 * Telegram Bot Webhook
 * Receives messages and button taps from the configured bot:
 * - /commands (add, check, undo) work without AI
 * - free text goes to the assistant, which records what it is told and answers questions
 * - bill photos are read by the AI into an expense
 * - /ask, /insight, /ai work like free text; /new forgets the conversation
 *
 * Setup: Set webhook URL via Telegram API:
 * https://api.telegram.org/bot<TOKEN>/setWebhook?url=<YOUR_DOMAIN>/api/telegram/webhook
 */
export async function POST(req: NextRequest) {
  try {
    if (!hasValidTelegramWebhookSecret(req)) {
      return new Response("OK", { status: 200 });
    }

    const body = await req.json();
    const callback = body?.callback_query;
    const message = body?.message;
    const chatRaw = callback ? callback.message?.chat?.id : message?.chat?.id;
    const photo = message ? receiptFileId(message) : null;
    if (!chatRaw || (!callback && !message?.text && !photo)) {
      return new Response("OK", { status: 200 });
    }

    const chatId = String(chatRaw);

    // Verify this is from the configured chat
    const configuredChatId = (await prisma.appSetting.findUnique({ where: { key: "telegramChatId" } }))?.value;
    if (configuredChatId && chatId !== configuredChatId) {
      return new Response("OK", { status: 200 }); // Ignore messages from other chats
    }

    const botToken = (await prisma.appSetting.findUnique({ where: { key: "telegramBotToken" } }))?.value;
    if (!botToken) return new Response("OK", { status: 200 });

    if (!(await firstTime(body.update_id))) return new Response("OK", { status: 200 });

    // Check if bot input is enabled
    const botInputEnabled = (await prisma.appSetting.findUnique({ where: { key: "telegramBotInput" } }))?.value === "true";
    if (!botInputEnabled) {
      await sendReply(botToken, chatId, "Bot input is disabled. Enable it in Settings → Notifications.");
      return new Response("OK", { status: 200 });
    }

    const { currency } = await getAppSettings();
    const ctx = { botToken, chatId };

    if (callback) {
      await handleCallback(botToken, chatId, callback, currency);
      return new Response("OK", { status: 200 });
    }

    if (photo) {
      await handleReceipt(botToken, chatId, photo, (message.caption ?? "").trim());
      return new Response("OK", { status: 200 });
    }

    const text: string = message.text.trim();
    const command = splitCommand(text);
    if (command) {
      const query = command.args.join(" ") || null;
      switch (command.name) {
        case "add":
          await handleAdd(ctx, text);
          break;
        case "undo":
          if (command.args.length) await sendReply(botToken, chatId, "Send /undo on its own. It removes the last one the bot added.");
          else await handleUndoCommand(botToken, chatId, currency);
          break;
        case "transfer":
        case "move":
          if (!command.args.length) await sendReply(botToken, chatId, TRANSFER_USAGE);
          else await handleTransfer(ctx, command.args);
          break;
        case "paycard":
        case "pay":
          await handlePayCard(ctx, command.args);
          break;
        case "lent":
        case "got":
        case "borrowed":
        case "repaid":
          if (!command.args.length) await sendReply(botToken, chatId, DUE_USAGE);
          else await handleDue(ctx, command.name, command.args);
          break;
        case "today":
          await sendReply(botToken, chatId, await todayReport(currency));
          break;
        case "week":
          await sendReply(botToken, chatId, await weekReport(currency));
          break;
        case "month":
          await sendReply(botToken, chatId, await monthReport(currency));
          break;
        case "balance":
        case "balances":
          await sendReply(botToken, chatId, await balanceReport(currency, query));
          break;
        case "card":
        case "cards":
          await sendReply(botToken, chatId, await cardReport(currency, query));
          break;
        case "budget":
        case "budgets":
          await sendReply(botToken, chatId, await budgetReport(currency));
          break;
        case "dues":
          await sendReply(botToken, chatId, await duesReport(currency));
          break;
        case "ask":
        case "insight":
        case "ai":
          if (!query) await sendReply(botToken, chatId, `Ask something after it, e.g. "/${command.name} How much did I spend this month?"`);
          else await handleAIQuery(botToken, chatId, query, currency);
          break;
        case "new":
          await forget();
          await sendReply(botToken, chatId, "Started fresh. I've forgotten what we said before.");
          break;
        case "help":
        case "start":
          await sendReply(botToken, chatId, HELP_TEXT);
          break;
        default:
          await sendReply(botToken, chatId, `Unknown command /${command.name}. Send /help to see what the bot can do.`);
      }
      return new Response("OK", { status: 200 });
    }

    await handleAIQuery(botToken, chatId, text, currency);
    return new Response("OK", { status: 200 });
  } catch (e) {
    console.error("Telegram webhook error:", e);
    return new Response("OK", { status: 200 });
  }
}

async function getAI() {
  const settings = await getAISettings();
  // The chosen provider if it has a key, otherwise the OpenAI key as before.
  return cloudModel(settings) ?? cloudModel({ ...settings, provider: "openai" });
}

/**
 * Checks what the AI returned against the real accounts and categories, then
 * saves it through createTransaction, the same path (and the same account rules)
 * as the app and /add. Returns an error message for the user, or null when saved.
 */
async function saveParsedTransaction(
  botToken: string,
  chatId: string,
  parsed: { type: "INCOME" | "EXPENSE"; amount: number; description?: string | null; accountId?: string | null; categoryId?: string | null },
  occurredAt: Date,
  accounts: Array<{ id: string; name: string; type: string }>,
  categories: Array<{ id: string; name: string; kind: string }>,
  extra?: string,
) {
  const allowed = accounts.filter((a) =>
    parsed.type === "INCOME" ? a.type !== "LOAN" : a.type === "SAVINGS" || a.type === "CASH" || a.type === "CREDIT",
  );
  const account = allowed.find((a) => a.id === parsed.accountId);
  if (!account) {
    return `Couldn't match an account that can take ${parsed.type === "INCOME" ? "income" : "an expense"}. Available: ${allowed.map((a) => a.name).join(", ")}`;
  }
  // Only keep a category that exists and fits the type; otherwise the app's default applies.
  const category = categories.find((c) => c.id === parsed.categoryId && c.kind === parsed.type);

  let created;
  try {
    created = await createTransaction({
      type: parsed.type,
      amount: Number(parsed.amount).toFixed(2),
      occurredAt,
      description: parsed.description ? String(parsed.description).slice(0, 200) : null,
      accountId: account.id,
      categoryId: category?.id ?? null,
    });
  } catch (e) {
    return `Couldn't add that: ${e instanceof Error ? e.message : "unknown error"}`;
  }
  const { currency } = await getAppSettings();
  await replyAdded(botToken, chatId, created.id, currency, extra);
  await remember({ question: "(A photo of a bill)", reply: "Saved.", recorded: [created.id] });
  return null;
}

/* ── Bill photos ─────────────────────────────────────────────────────────── */

/** The file id of a photo, or of an image sent as a file; null for anything else. */
function receiptFileId(message: {
  photo?: Array<{ file_id: string; file_size?: number }>;
  document?: { file_id: string; mime_type?: string; file_size?: number };
}) {
  if (Array.isArray(message.photo) && message.photo.length) return message.photo[message.photo.length - 1].file_id;
  if (message.document?.mime_type?.startsWith("image/")) return message.document.file_id;
  return null;
}

/**
 * A photo of a bill or receipt: the AI reads the total, the shop and the date,
 * then it is saved as an expense like any other bot entry. The caption can name
 * the account ("from HDFC") and the category ("fuel from HDFC").
 */
async function handleReceipt(botToken: string, chatId: string, fileId: string, caption: string) {
  const ai = await getAI();
  if (!ai) {
    await sendReply(botToken, chatId, "Reading bills needs an OpenAI or Gemini key (Settings → AI). Without one, use /add 450 food from HDFC.");
    return;
  }

  const file = await downloadFile(botToken, fileId);
  if (!file) {
    await sendReply(botToken, chatId, "Couldn't download that photo. Try sending it again.");
    return;
  }
  if (file.bytes.length > 8 * 1024 * 1024) {
    await sendReply(botToken, chatId, "That image is too large. Send it as a photo (not a file) so Telegram shrinks it.");
    return;
  }

  const [settings, accounts, categories] = await Promise.all([
    getAppSettings(),
    prisma.account.findMany({ where: { archived: false }, select: { id: true, name: true, type: true } }),
    prisma.category.findMany({ where: { archived: false }, select: { id: true, name: true, kind: true } }),
  ]);
  const expenseCategories = categories.filter((c) => c.kind === "EXPENSE");

  // The caption picks the account the same way /add does: "from <account>".
  const fromAt = caption.toLowerCase().search(/\b(from|via|using)\s+\S/);
  const accountQuery = fromAt >= 0 ? caption.slice(fromAt).replace(/^\S+\s+/, "").trim() : null;
  const captionNote = (fromAt >= 0 ? caption.slice(0, fromAt) : caption).trim();
  const payable = accounts.filter((a) => a.type === "SAVINGS" || a.type === "CASH" || a.type === "CREDIT");
  let account = accountQuery ? null : payable.find((a) => a.id === settings.defaultAccountId) ?? null;
  if (accountQuery) {
    const { match, ambiguous } = matchByName(payable, accountQuery);
    if (!match) {
      await sendReply(
        botToken,
        chatId,
        ambiguous.length
          ? `"${accountQuery}" matches ${ambiguous.map((a) => a.name).join(", ")}. Send the photo again with more of the name.`
          : `No account matches "${accountQuery}". Accounts: ${payable.map((a) => a.name).join(", ")}`,
      );
      return;
    }
    account = match;
  }
  if (!account) {
    await sendReply(botToken, chatId, `Which account paid? Send the photo again with a caption like "from ${payable[0]?.name ?? "HDFC"}", or set a default account in Settings.`);
    return;
  }

  const today = getLocalDateString();
  const prompt = `This is a photo of a bill, receipt or payment screen. Read the final amount paid.

Today's date is ${today}.
Expense categories: ${expenseCategories.map((c) => `${c.name} (id:${c.id})`).join(", ")}
${captionNote ? `The user's note: "${captionNote}" (it may name the category).` : ""}

Respond ONLY with JSON:
{"amount":1234.5,"merchant":"<shop or payee, short>","date":"YYYY-MM-DD or null","categoryId":"<id or null>","error":null}
- amount is the grand total actually paid (after tax and discounts), as a number
- date is the bill's date if printed, else null
If it is not a bill or the total can't be read: {"error":"<short reason>"}`;

  try {
    let content: string;
    try {
      content = await cloudChat(
        ai,
        [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${file.mime};base64,${file.bytes.toString("base64")}` } },
            ],
          },
        ],
        { maxTokens: 300, temperature: 0 },
      );
    } catch (e) {
      console.error("Telegram AI error:", e);
      await sendReply(botToken, chatId, `Couldn't read the photo. The model ${ai.model} may not accept images; check it in Settings → AI.`);
      return;
    }
    const json = content.match(/\{[\s\S]*\}/);
    const parsed = json ? JSON.parse(json[0]) : null;
    if (!parsed || parsed.error) {
      await sendReply(botToken, chatId, `Couldn't read a total from that photo${parsed?.error ? `: ${parsed.error}` : ""}. Use /add 450 food instead.`);
      return;
    }
    const amount = Number(parsed.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
      await sendReply(botToken, chatId, "Couldn't read a total from that photo. Use /add 450 food instead.");
      return;
    }

    // Use the printed date only when it is plausible: not in the future and within 60 days.
    const printed = parseModelDate(parsed.date);
    const daysOld = printed ? (Date.parse(today) - Date.parse(printed)) / 86_400_000 : NaN;
    const day = printed && daysOld >= 0 && daysOld <= 60 ? printed : today;
    const merchant = typeof parsed.merchant === "string" ? parsed.merchant.trim() : "";

    const error = await saveParsedTransaction(
      botToken,
      chatId,
      {
        type: "EXPENSE",
        amount,
        description: [merchant, captionNote].filter(Boolean).join(" · ") || "Bill",
        accountId: account.id,
        categoryId: parsed.categoryId,
      },
      new Date(`${day}T00:00:00.000Z`),
      accounts,
      categories,
      "Read from the photo. Check the amount.",
    );
    if (error) await sendReply(botToken, chatId, error);
  } catch {
    await sendReply(botToken, chatId, "Couldn't read that photo. Please try again.");
  }
}

function getLocalDateString(date = new Date(), timeZone = APP_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;

  if (!year || !month || !day) return date.toISOString().slice(0, 10);
  return `${year}-${month}-${day}`;
}

function parseModelDate(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;

  const [, year, month, day] = match;
  const date = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== `${year}-${month}-${day}`) return null;

  return `${year}-${month}-${day}`;
}

/** Shown as plain messages, so there are no charts to pick. */
const TELEGRAM_PLACE = `WHERE THIS IS SHOWN
- A Telegram message on a phone. Keep it to four lines unless they ask for more.
- Each entry you save is sent as its own message with its details, so don't describe it again. When saving was all they wanted, answer with only: DONE`;

/** The provider to use here. Ollama runs at home, so a cloud key comes first if there is one. */
async function usableAI() {
  const settings = await getAISettings();
  if (cloudModel(settings)) return settings;
  const openai = { ...settings, provider: "openai" as const };
  if (cloudModel(openai)) return openai;
  return isReady(settings) ? settings : null;
}

/** Free text and /ask: a question, something to record, or a follow-up to either. */
async function handleAIQuery(botToken: string, chatId: string, query: string, currency: string) {
  const settings = await usableAI();
  if (!settings) {
    await sendReply(
      botToken,
      chatId,
      "No AI key is saved, so the bot can't read free text. Set it in Settings → AI, or use /add (e.g. /add 450 food from HDFC). Send /help for all commands.",
    );
    return;
  }
  try {
    const answer = await askAssistant(settings, query, { history: await recall(), place: TELEGRAM_PLACE });
    for (const id of answer.recorded) await replyAdded(botToken, chatId, id, currency);
    const justSaved = answer.recorded.length > 0 && (answer.direct || /^\W*done\W*$/i.test(answer.reply));
    if (!justSaved) await sendReply(botToken, chatId, answer.reply);
    await remember({
      question: query,
      reply: justSaved ? "Saved." : answer.reply,
      ...(answer.recorded.length > 0 ? { recorded: answer.recorded } : {}),
    });
  } catch (e) {
    console.error("Telegram AI error:", e);
    await sendReply(botToken, chatId, `Couldn't do that: ${e instanceof Error ? e.message : "the AI didn't answer"}`);
  }
}
