import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasValidTelegramWebhookSecret } from "@/lib/machine-auth";
import { totalsForRange } from "@/lib/finance/analytics";
import { rangeForKind } from "@/lib/finance/dates";
import { createTransaction } from "@/lib/services/transactions";
import { getAppSettings } from "@/lib/services/settings";
import { matchByName } from "@/lib/telegram/add-command";
import { downloadFile, sendMessage } from "@/lib/telegram/api";
import { handleCallback, handleUndoCommand, replyAdded } from "@/lib/telegram/entries";
import { handleAdd, handleDue, handlePayCard, handleTransfer } from "@/lib/telegram/handlers";
import { DUE_USAGE, TRANSFER_USAGE, splitCommand } from "@/lib/telegram/money-commands";
import { balanceReport, budgetReport, cardReport, duesReport, monthReport, todayReport, weekReport } from "@/lib/telegram/reports";

export const dynamic = "force-dynamic";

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
  "With an OpenAI key (Settings → AI):\n" +
  "  Spent 500 on Amazon from HDFC\n" +
  "  Send a photo of a bill (add \"from HDFC\" as the caption to pick the account)\n" +
  "  /ask How much did I spend this month?";

/**
 * Telegram Bot Webhook
 * Receives messages and button taps from the configured bot:
 * - /commands (add, check, undo) work without AI
 * - free text and bill photos are read by the AI into an income or expense
 * - /ask, /insight, /ai answer questions with the AI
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
          else await handleAIQuery(botToken, chatId, query);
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

    // Route: Transaction parsing
    await handleTransaction(botToken, chatId, text);
    return new Response("OK", { status: 200 });
  } catch (e) {
    console.error("Telegram webhook error:", e);
    return new Response("OK", { status: 200 });
  }
}

async function getOpenAI() {
  const openaiKey = (await prisma.appSetting.findUnique({ where: { key: "openaiApiKey" } }))?.value;
  const openaiModel = (await prisma.appSetting.findUnique({ where: { key: "openaiModel" } }))?.value ?? "gpt-5-mini";
  return { openaiKey, openaiModel };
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
  return null;
}

async function handleTransaction(botToken: string, chatId: string, text: string) {
  const { openaiKey, openaiModel } = await getOpenAI();

  if (!openaiKey) {
    await sendReply(
      botToken,
      chatId,
      "OpenAI API key not configured, so the bot can't read free text. Set it in Settings → AI, or use /add (e.g. /add 450 food from HDFC). Send /help for all commands.",
    );
    return;
  }

  // Get accounts and categories for context
  const accounts = await prisma.account.findMany({ where: { archived: false }, select: { id: true, name: true, type: true } });
  const categories = await prisma.category.findMany({ where: { archived: false }, select: { id: true, name: true, kind: true } });

  const accountList = accounts.map((a) => `${a.name} (${a.type}, id:${a.id})`).join(", ");
  const categoryList = categories.map((c) => `${c.name} (${c.kind}, id:${c.id})`).join(", ");

  const today = getLocalDateString(); // e.g. "2026-05-23"
  const currentYear = Number(today.slice(0, 4));

  const prompt = `Parse this message into a financial transaction. ONLY income or expense transactions are allowed.

Today's date is: ${today}. The current year is ${currentYear}.

Available accounts: ${accountList}
Available categories: ${categoryList}

Rules:
- Match account names loosely (HDFC matches "HDFC Savings", SBI matches "SBI Account")
- Match category names loosely (food/groceries → Food, shopping/amazon → Shopping)
- If no date mentioned, use today's date: ${today}
- If user says "today", use: ${today}
- If user says "yesterday", use one day before ${today}
- If the user mentions a day/month but no year, use the current year: ${currentYear}
- Never use your model training date or knowledge cutoff date as the transaction date
- If type is not clearly income or expense, respond with error
- Transfers, investments, loan payments, credit payments are NOT allowed via bot

Respond ONLY with valid JSON in this exact format:
{"type":"EXPENSE","amount":500,"description":"Amazon order","accountId":"<id>","categoryId":"<id or null>","occurredAt":"${today}","error":null}

Or if it cannot be parsed or is not income/expense:
{"error":"<reason>"}

User message: "${text}"`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: openaiModel,
        messages: [{ role: "user", content: prompt }],
        max_completion_tokens: 200,
        ...(usesDefaultSampling(openaiModel) ? { reasoning_effort: "minimal" } : {}),
        ...(!usesDefaultSampling(openaiModel) ? { temperature: 0 } : {}),
      }),
    });

    if (!res.ok) {
      await sendReply(botToken, chatId, `Failed to process. OpenAI API error for ${openaiModel}. Check the model in Settings → AI.`);
      return;
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content ?? "";

    // Extract JSON from response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      await sendReply(botToken, chatId, "Could not understand. Try: \"Spent 500 on groceries from HDFC\"");
      return;
    }

    const parsed = JSON.parse(jsonMatch[0]);

    if (parsed.error) {
      await sendReply(
        botToken,
        chatId,
        `Cannot process: ${parsed.error}\n\nFree text records income and expense. For the rest: /transfer, /paycard, /lent, /borrowed. Send /help for examples.`,
      );
      return;
    }

    // Validate
    if (!["INCOME", "EXPENSE"].includes(parsed.type)) {
      await sendReply(botToken, chatId, "Free text records income and expense only. For the rest: /transfer, /paycard, /lent, /borrowed.");
      return;
    }

    const amount = Number(parsed.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      await sendReply(botToken, chatId, "Could not determine the amount. Try: \"Spent 500 on groceries from HDFC\"");
      return;
    }

    // The model can hallucinate dates from its training cutoff. Keep final date
    // resolution deterministic for relative or omitted dates.
    const occurredAtDate = resolveTelegramTransactionDate(text, parsed.occurredAt, today);
    const txnDate = new Date(`${occurredAtDate}T00:00:00.000Z`);

    const error = await saveParsedTransaction(
      botToken,
      chatId,
      { type: parsed.type, amount, description: parsed.description, accountId: parsed.accountId, categoryId: parsed.categoryId },
      txnDate,
      accounts,
      categories,
    );
    if (error) await sendReply(botToken, chatId, error);
  } catch (e) {
    await sendReply(botToken, chatId, "Error processing message. Please try again.");
  }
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
  const { openaiKey, openaiModel } = await getOpenAI();
  if (!openaiKey) {
    await sendReply(botToken, chatId, "Reading bills needs an OpenAI key (Settings → AI). Without one, use /add 450 food from HDFC.");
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
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: openaiModel,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: `data:${file.mime};base64,${file.bytes.toString("base64")}` } },
            ],
          },
        ],
        max_completion_tokens: 300,
        ...(usesDefaultSampling(openaiModel) ? { reasoning_effort: "minimal" } : {}),
        ...(!usesDefaultSampling(openaiModel) ? { temperature: 0 } : {}),
      }),
    });
    if (!res.ok) {
      await sendReply(botToken, chatId, `Couldn't read the photo. The model ${openaiModel} may not accept images; check it in Settings → AI.`);
      return;
    }
    const content: string = (await res.json()).choices?.[0]?.message?.content ?? "";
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

function resolveTelegramTransactionDate(message: string, aiOccurredAt: unknown, today: string): string {
  const normalized = message.toLowerCase();

  if (/\bday before yesterday\b/.test(normalized)) return addDaysToDateString(today, -2);
  if (/\byesterday\b/.test(normalized)) return addDaysToDateString(today, -1);
  if (/\btoday\b/.test(normalized)) return today;

  const parsedDate = parseModelDate(aiOccurredAt);
  const hasExplicitDate = messageHasExplicitDate(normalized);

  if (!hasExplicitDate) return today;
  if (!parsedDate) return today;

  const hasExplicitYear = messageHasExplicitYear(normalized);
  if (hasExplicitYear) return parsedDate;

  const currentYear = today.slice(0, 4);
  return `${currentYear}-${parsedDate.slice(5)}`;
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

function messageHasExplicitDate(message: string): boolean {
  return (
    /\b(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\b/.test(message) ||
    /\b\d{1,2}(?:st|nd|rd|th)\b/.test(message) ||
    /\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/.test(message)
  );
}

function messageHasExplicitYear(message: string): boolean {
  return /\b(?:19|20)\d{2}\b/.test(message) || /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(message);
}

function addDaysToDateString(dateString: string, days: number): string {
  const [year, month, day] = dateString.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

async function handleAIQuery(botToken: string, chatId: string, query: string) {
  const openaiKey = (await prisma.appSetting.findUnique({ where: { key: "openaiApiKey" } }))?.value;
  const openaiModel = (await prisma.appSetting.findUnique({ where: { key: "openaiModel" } }))?.value ?? "gpt-5-mini";
  const shareDetails = (await prisma.appSetting.findUnique({ where: { key: "aiShareDetails" } }))?.value === "true";

  if (!openaiKey) {
    await sendReply(botToken, chatId, "OpenAI API key not configured. Set it in Settings → AI.");
    return;
  }

  // Build context (same as the dashboard AI chat)
  const accounts = await prisma.account.findMany({ where: { archived: false } });
  const holdings = await prisma.holding.findMany({ where: { archived: false } });

  let context = "ACCOUNTS:\n";
  for (const a of accounts) context += `- ${a.name} (${a.type}): Opening ${a.openingBalance}\n`;

  context += "\nINVESTMENTS:\n";
  for (const h of holdings) {
    const val = Number(h.units) * Number(h.currentPrice ?? h.avgBuyPrice);
    context += `- ${h.name} (${h.type}): value ~${val.toFixed(0)}\n`;
  }

  if (shareDetails) {
    const txns = await prisma.transaction.findMany({
      orderBy: { occurredAt: "desc" },
      take: 30,
      include: { category: true, account: true, trade: { include: { holding: true } } },
    });
    context += "\nRECENT TRANSACTIONS:\n";
    for (const t of txns) context += `- ${t.occurredAt.toISOString().slice(0, 10)} ${telegramTransactionTypeLabel(t)} ${t.amount} ${t.description ?? ""} [${t.category?.name ?? t.trade?.holding?.name ?? ""}]\n`;
  } else {
    // Same totals as the dashboard (skips investment flows and money lent or borrowed).
    const month = await totalsForRange(rangeForKind("MONTH"));
    const inc = month.income.toNumber(), exp = month.expense.toNumber();
    context += `\nTHIS MONTH: Income=${inc.toFixed(0)}, Expenses=${exp.toFixed(0)}, Net=${(inc - exp).toFixed(0)}\n`;
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
      body: JSON.stringify({
        model: openaiModel,
        messages: [
          { role: "system", content: `You are Finarc AI, a personal finance assistant responding via Telegram. Rules:\n- Keep responses SHORT (max 3-4 lines)\n- Use plain text only, no markdown\n- Give direct numbers and facts\n- Don't explain what you can't do, just answer what you can\n- Format amounts clearly\n- If asked about investments, show: name, buy price, current value if available\n- Never say "based on the data provided" or similar filler\n\nUser's financial data:\n${context}` },
          { role: "user", content: query },
        ],
        max_completion_tokens: 300,
        ...(usesDefaultSampling(openaiModel) ? { reasoning_effort: "minimal" } : {}),
        ...(!usesDefaultSampling(openaiModel) ? { temperature: 0.7 } : {}),
      }),
    });

    if (!res.ok) { await sendReply(botToken, chatId, "AI query failed."); return; }
    const data = await res.json();
    const reply = data.choices?.[0]?.message?.content ?? "No response";
    await sendReply(botToken, chatId, reply);
  } catch {
    await sendReply(botToken, chatId, "Failed to get AI response.");
  }
}

function telegramTransactionTypeLabel(tx: { type: string; trade?: { action: string; holding: { type: string; assetClass: string } } | null }) {
  if (tx.trade) {
    if (tx.trade.holding.type === "PROVIDENT_FUND") return "INVESTMENT_PF";
    if (tx.trade.holding.assetClass === "RECURRING_DEPOSIT") return "INVESTMENT_RD";
    if (tx.trade.action === "DIVIDEND" || tx.trade.action === "INTEREST") return "INVESTMENT_INCOME";
    if (tx.trade.action === "SELL" || tx.trade.action === "MATURITY") return "INVESTMENT_REDEMPTION";
    return "INVESTMENT_BUY";
  }
  return tx.type;
}

function usesDefaultSampling(model: string) {
  return /^gpt-5(?:[.-]|$)/.test(model);
}

