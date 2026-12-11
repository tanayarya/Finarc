import { getCurrencyMeta } from "@/lib/currencies";
import { financeDayLabel } from "@/lib/finance/dates";

/** Thin wrappers over the Telegram Bot API, plus the bot's money and date formats. */

export interface InlineButton {
  text: string;
  callback_data: string;
}
export type InlineKeyboard = InlineButton[][];

async function call(
  botToken: string,
  method: string,
  body: Record<string, unknown>,
) {
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return res.ok;
  } catch (e) {
    console.error(`Telegram ${method} failed:`, e);
    return false;
  }
}

export function sendMessage(
  botToken: string,
  chatId: string,
  text: string,
  keyboard?: InlineKeyboard,
) {
  return call(botToken, "sendMessage", {
    chat_id: chatId,
    text,
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

export function editMessage(
  botToken: string,
  chatId: string,
  messageId: number,
  text: string,
  keyboard?: InlineKeyboard,
) {
  return call(botToken, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    reply_markup: { inline_keyboard: keyboard ?? [] },
  });
}

export function editKeyboard(
  botToken: string,
  chatId: string,
  messageId: number,
  keyboard: InlineKeyboard,
) {
  return call(botToken, "editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: keyboard },
  });
}

export function answerCallback(
  botToken: string,
  callbackId: string,
  text?: string,
) {
  return call(botToken, "answerCallbackQuery", {
    callback_query_id: callbackId,
    ...(text ? { text } : {}),
  });
}

/** Downloads a file the user sent (photos are at most 20 MB through the Bot API). */
export async function downloadFile(botToken: string, fileId: string) {
  const meta = await fetch(
    `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
  );
  if (!meta.ok) return null;
  const path: string | undefined = (await meta.json())?.result?.file_path;
  if (!path) return null;
  const file = await fetch(
    `https://api.telegram.org/file/bot${botToken}/${path}`,
  );
  if (!file.ok) return null;
  const ext = path.split(".").pop()?.toLowerCase();
  const mime =
    ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return { bytes: Buffer.from(await file.arrayBuffer()), mime };
}

/** Money in the app's currency, written the way that currency's country writes it. */
export function formatMoney(
  amount: number | string | { toString(): string },
  currency: string,
) {
  const value = Number(amount.toString());
  const { locale } = getCurrencyMeta(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

/** "11 Dec"-style day in the app's finance time zone. */
export function formatDay(date: Date) {
  // financeDayLabel gives "Dec 11"; the bot reads better day-first.
  const [month, day] = financeDayLabel(date).split(" ");
  return `${day} ${month}`;
}

export function formatPercent(ratio: number) {
  return `${Math.round(ratio * 100)}%`;
}
