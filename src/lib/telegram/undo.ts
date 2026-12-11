/**
 * `/undo` for the Telegram bot: removes the last transaction the bot added.
 *
 * The bot keeps a short list of the transactions it created (newest last) in
 * the AppSetting below. `/undo` only ever touches entries on that list, so it
 * can't remove anything added in the app, and only within UNDO_WINDOW_MS.
 */

export const UNDO_SETTING_KEY = "telegramUndoStack";
export const UNDO_LIMIT = 10;
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface UndoEntry {
  id: string;
  /** When the bot added it (ms since epoch). */
  at: number;
  /**
   * Set when the transaction belongs to a due (/lent, /borrowed, /got, /repaid):
   * undoing it also removes the due ("create") or takes back the repayment ("settle").
   */
  due?: { id: string; kind: "create" | "settle"; amount: string };
}

export function isUndoCommand(text: string) {
  return /^\/undo(?:@\w+)?\s*$/i.test(text.trim());
}

export function readUndoStack(raw: string | null | undefined): UndoEntry[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is UndoEntry =>
        !!e &&
        typeof e === "object" &&
        typeof (e as UndoEntry).id === "string" &&
        typeof (e as UndoEntry).at === "number",
    );
  } catch {
    return [];
  }
}

/** Adds a new entry and drops anything past the limit or older than the window. */
export function pushUndo(
  stack: UndoEntry[],
  id: string,
  now: number,
  due?: UndoEntry["due"],
): UndoEntry[] {
  const entry: UndoEntry = due ? { id, at: now, due } : { id, at: now };
  return [
    ...stack.filter((e) => now - e.at < UNDO_WINDOW_MS && e.id !== id),
    entry,
  ].slice(-UNDO_LIMIT);
}

/** The live entry for one transaction (used by the buttons under a bot reply). */
export function findUndo(
  stack: UndoEntry[],
  id: string,
  now: number,
): UndoEntry | null {
  return stack.find((e) => e.id === id && now - e.at < UNDO_WINDOW_MS) ?? null;
}

/** The list without one transaction (and without expired entries). */
export function removeUndo(
  stack: UndoEntry[],
  id: string,
  now: number,
): UndoEntry[] {
  return stack.filter((e) => e.id !== id && now - e.at < UNDO_WINDOW_MS);
}

/** Newest entry still inside the window, plus the list without it (and without expired ones). */
export function popUndo(
  stack: UndoEntry[],
  now: number,
): { entry: UndoEntry | null; rest: UndoEntry[] } {
  const live = stack.filter((e) => now - e.at < UNDO_WINDOW_MS);
  const entry = live.at(-1) ?? null;
  return { entry, rest: entry ? live.slice(0, -1) : live };
}
