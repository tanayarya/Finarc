import type { AICard } from "@/lib/ai-cards";

/** One question and its answer in the assistant. */
export interface ChatTurn {
  id: number;
  question: string;
  status: "loading" | "done" | "error";
  reply: string;
  cards: AICard[];
  /** Follow-up questions that fit the answer. */
  next?: string[];
  /** What was looked up for it. */
  sources?: string[];
  /** Entries it saved, shown as cards below it. */
  recorded?: string[];
  /** What is being looked up right now, while it loads. */
  looking?: string;
}

const KEY = "finarc_chat";
const KEEP = 30;

/** The talk so far, kept for this tab only, so a reload doesn't lose it. Gone when the tab closes, on logout and on Clear. */
export function recallChat(): ChatTurn[] {
  try {
    const turns: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(turns) ? turns.filter((t) => t?.status === "done" && typeof t.question === "string") : [];
  } catch {
    return [];
  }
}

export function rememberChat(turns: ChatTurn[]) {
  const answered = turns.filter((t) => t.status === "done").slice(-KEEP);
  try {
    if (answered.length > 0) sessionStorage.setItem(KEY, JSON.stringify(answered));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be full or off; the chat still works, it just won't survive a reload.
  }
}

export const forgetChat = () => rememberChat([]);
