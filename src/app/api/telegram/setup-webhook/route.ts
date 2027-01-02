import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getTelegramWebhookSecret } from "@/lib/machine-auth";

export const dynamic = "force-dynamic";

const BOT_COMMANDS = [
  { command: "add", description: "Add an expense: /add 450 food from HDFC" },
  { command: "new", description: "Forget what we said and start fresh" },
  { command: "today", description: "Spent and earned today" },
  { command: "week", description: "The last 7 days" },
  { command: "month", description: "This month so far" },
  { command: "balance", description: "Account balances" },
  { command: "card", description: "Card statements and due dates" },
  { command: "budget", description: "What's left in each budget" },
  { command: "dues", description: "Who owes you, and whom you owe" },
  { command: "transfer", description: "Move money: /transfer 5000 HDFC to Cash" },
  { command: "paycard", description: "Pay a card's statement" },
  { command: "lent", description: "Lent money: /lent 500 to Ravi" },
  { command: "got", description: "Got money back: /got 500 from Ravi" },
  { command: "borrowed", description: "Borrowed: /borrowed 2000 from Asha" },
  { command: "repaid", description: "Paid back: /repaid 2000 to Asha" },
  { command: "undo", description: "Remove the last one the bot added" },
  { command: "ask", description: "Ask the AI about your money" },
  { command: "help", description: "Everything the bot can do" },
];

/**
 * Register the Telegram webhook.
 * Call this after configuring bot token and deploying.
 * Body: { webhookUrl: "https://your-domain.com/api/telegram/webhook" }
 */
export async function POST(req: NextRequest) {
  try {
    const { webhookUrl } = await req.json();
    if (!webhookUrl) return fail("webhookUrl required", 400);

    const botToken = (await prisma.appSetting.findUnique({ where: { key: "telegramBotToken" } }))?.value;
    if (!botToken) return fail("Bot token not configured", 400);

    const secretToken = getTelegramWebhookSecret();
    const res = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: webhookUrl, ...(secretToken ? { secret_token: secretToken } : {}) }),
    });

    const data = await res.json();
    if (!data.ok) return fail(data.description ?? "Failed to set webhook", 400);

    // Fill the bot's "/" menu. Failing here doesn't affect the webhook.
    await fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands: BOT_COMMANDS }),
    }).catch(() => null);

    // Save webhook URL
    await prisma.appSetting.upsert({
      where: { key: "telegramWebhookUrl" },
      update: { value: webhookUrl },
      create: { key: "telegramWebhookUrl", value: webhookUrl },
    });

    return ok({ success: true, description: data.description });
  } catch (e) {
    return handleError(e);
  }
}
