import { prisma } from "@/lib/prisma";
import { setAppSetting } from "@/lib/services/settings";

/**
 * What was said to the bot lately, so "and last month?" or "make it 300" is
 * understood. Short, and forgotten a few hours after the last message.
 */
export const MEMORY_KEY = "telegramChatMemory";
export const MEMORY_MS = 6 * 60 * 60 * 1000;
const MEMORY_TURNS = 8;
const LONGEST = 1500;

export interface BotTurn {
  question: string;
  reply: string;
  recorded?: string[];
  at: number;
}

export function readMemory(raw: string | null | undefined, now: number): BotTurn[] {
  try {
    const turns: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(turns)) return [];
    const good = turns.filter((t): t is BotTurn => typeof t?.question === "string" && typeof t?.reply === "string" && typeof t?.at === "number");
    // All of it goes together: half a conversation would only confuse.
    return good.length > 0 && now - good[good.length - 1].at < MEMORY_MS ? good : [];
  } catch {
    return [];
  }
}

export function addToMemory(turns: BotTurn[], turn: BotTurn): BotTurn[] {
  return [...turns, { ...turn, question: turn.question.slice(0, LONGEST), reply: turn.reply.slice(0, LONGEST) }].slice(-MEMORY_TURNS);
}

export async function recall(now = Date.now()) {
  return readMemory((await prisma.appSetting.findUnique({ where: { key: MEMORY_KEY } }))?.value, now);
}

export async function remember(turn: Omit<BotTurn, "at">, now = Date.now()) {
  await setAppSetting(MEMORY_KEY, JSON.stringify(addToMemory(await recall(now), { ...turn, at: now })));
}

export async function forget() {
  await prisma.appSetting.deleteMany({ where: { key: MEMORY_KEY } });
}

/* ── Each message once ─────────────────────────────────────────────────── */

const SEEN_KEY = "telegramSeenUpdates";

/**
 * Telegram sends a message again when an answer takes long. True the first time
 * only, so a slow answer can't record the same expense twice.
 */
export async function firstTime(updateId: unknown) {
  if (typeof updateId !== "number") return true;
  const raw = (await prisma.appSetting.findUnique({ where: { key: SEEN_KEY } }))?.value ?? "";
  const seen = raw.split(",").filter(Boolean);
  if (seen.includes(String(updateId))) return false;
  await setAppSetting(SEEN_KEY, [...seen, updateId].slice(-20).join(","));
  return true;
}
