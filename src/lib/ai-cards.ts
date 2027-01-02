/**
 * The assistant's answers come with cards drawn from the app's own figures.
 * The model only names which cards fit; it never supplies the numbers in them.
 */
export const AI_CARDS = {
  networth: "what they own and owe in total",
  cashflow: "money in and out this month",
  spending: "spending by category this month",
  budgets: "budget progress",
  upcoming: "bills and payments coming up",
  cards: "credit card balances and due dates",
  accounts: "account balances",
  investments: "current value of the whole portfolio and its profit",
  invested: "money put into the whole portfolio by type, without returns",
} as const;

export type AICard = keyof typeof AI_CARDS;
const NAMES = Object.keys(AI_CARDS) as AICard[];
const MAX = 2;

/** Added to the system prompt so the model ends with "SHOW: budgets". */
export const CARD_RULE = `THE LAST LINE
- End with one extra line in exactly this form: SHOW: name\n  It draws charts under the answer, from 1 or 2 of these names (comma separated): ${NAMES.map(
  (name) => `${name} (${AI_CARDS[name]})`,
).join(", ")}.
  A chart always shows the whole picture for now, so pick one only when the question is about that. Write SHOW: none when they want a single figure, one fund, account or category, another period, or when the chart would show something they asked to leave out`;

const KEYWORDS: Array<[AICard, RegExp]> = [
  ["budgets", /\bbudgets?\b|over ?spen|\blimits?\b/i],
  ["cards", /\bcredit\b|\bcards?\b|utili[sz]ation/i],
  ["upcoming", /\bdue\b|\bbills?\b|upcoming|coming up|next week|this week|\bemis?\b|recurring|subscription/i],
  ["investments", /invest|portfolio|stocks?\b|mutual|\bfunds?\b|holdings?|\bsips?\b|returns?\b|profit/i],
  ["networth", /net ?worth|\bworth\b|\bown\b|\bowe\b|assets|liabilit|loans?\b|debts?\b/i],
  ["spending", /spen[dt]|money (go|went)|categor|expens|where (did|does|is)/i],
  ["cashflow", /cash ?flow|income|earn|sav(e|ed|ing)\b|this month|doing/i],
  ["accounts", /accounts?\b|balances?\b|savings\b|bank|cash\b|how much (do i|money)/i],
];

/** They want one thing and nothing around it: "only the invested amount, no returns". */
const NARROW = /\b(only|exclud\w*|without|except|(don'?t|do not) (need|want|include|show|give|tell))\b/i;

/** Best guess from the question, for models that skip the SHOW line and for when the AI can't be reached. */
export function cardsForQuestion(question: string): AICard[] {
  if (NARROW.test(question)) return [];
  return KEYWORDS.filter(([, words]) => words.test(question))
    .map(([name]) => name)
    .slice(0, MAX);
}

/** Added to the prompt so the model offers what to ask next. */
export const NEXT_RULE = `- Before that line, add one more: NEXT: question | question
  Two or three short follow-ups the user may well ask now, under 34 characters each, in their words and language, that you can answer from their data. Nothing already asked or answered`;

const NEXT_MAX = 44;

/** Takes a "WORD: ..." line out of the text. */
function takeLine(text: string, word: string): [string, string | null] {
  const match = text.match(new RegExp(`^[\\s*_[(]*${word}\\s*:\\s*(.*)$`, "im"));
  return match ? [text.replace(match[0], ""), match[1]] : [text, null];
}

export interface ReadReply {
  reply: string;
  cards: AICard[];
  /** Follow-up questions that fit the answer. */
  next: string[];
}

/** Splits the model's reply into what to say, which cards to draw and what to ask next. */
export function readReply(raw: string, question: string): ReadReply {
  const [withoutShow, show] = takeLine(raw, "SHOW");
  const [reply, ahead] = takeLine(withoutShow, "NEXT");
  const asked: string[] = show?.toLowerCase().match(/[a-z]+/g) ?? [];
  const cards =
    show === null
      ? cardsForQuestion(question)
      : NARROW.test(question)
        ? []
        : NAMES.filter((name) => asked.includes(name)).sort((a, b) => asked.indexOf(a) - asked.indexOf(b));
  const next = (ahead ?? "")
    .split("|")
    .map((q) => q.replace(/^[\s*_]+|[\s*_\]]+$/g, ""))
    .map((q) => q.charAt(0).toUpperCase() + q.slice(1))
    .filter((q) => q.length > 3 && q.length <= NEXT_MAX && q.toLowerCase() !== question.trim().toLowerCase());
  return { reply: reply.trim(), cards: cards.slice(0, MAX), next: [...new Set(next)].slice(0, 3) };
}

export interface ReplyParts {
  /** The first sentence: the answer itself. */
  lead: string;
  /** Anything after it. */
  notes: string[];
  /** "Groceries: ₹12,000" lines, shown as a table. */
  rows: Array<{ label: string; value: string }>;
}

/**
 * Drops markdown the model was told not to use, and finds the shape in what is
 * left. While `writing`, a first list line waits for the second, which decides
 * whether it is a list at all.
 */
export function shapeReply(text: string, writing = false): ReplyParts {
  const lines = text
    .replace(/```\w*|`/g, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .split("\n")
    .map((line) => line.replace(/^\s*(#{1,6}|[-*•]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);

  const rows: ReplyParts["rows"] = [];
  const prose: string[] = [];
  for (const line of lines) {
    const pair = line.match(/^([^:]{2,64}):\s*(.{1,40})$/);
    if (pair && /\d/.test(pair[2])) rows.push({ label: pair[1].trim(), value: pair[2].replace(/[.;,]$/, "").trim() });
    else prose.push(line);
  }
  // One pair alone reads better as a sentence than as a table.
  if (rows.length === 1 && writing) rows.length = 0;
  if (rows.length === 1) {
    prose.push(`${rows[0].label}: ${rows[0].value}`);
    rows.length = 0;
  }

  const [first = "", ...others] = prose;
  // A sentence ends at punctuation followed by a capital, so "Rs. 500" and "1.5" stay whole.
  const cut = first.match(/^(.{12,}?[.!?])\s+(?=[A-Z₹$€£])(.+)$/);
  return cut
    ? { lead: cut[1], notes: [cut[2], ...others], rows }
    : { lead: first.replace(/:$/, ""), notes: others, rows };
}

const MONEY =
  /((?:[-−+]?(?:₹|\$|€|£|¥|Rs\.?\s?)|\b(?:INR|USD|EUR|GBP|JPY)\s)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:K|L|Cr|M|B|lakh|crore)\b)?|\d[\d,]*(?:\.\d+)?%)/;

/** The size of an amount as written, for drawing it: "₹1.2L" is 120000. Null when it isn't one amount of money. */
export function amountOf(value: string): number | null {
  const parts = splitAmounts(value).filter((part) => part.text.trim());
  if (parts.length !== 1 || !parts[0].amount || /%$/.test(value)) return null;
  const match = value.match(/(\d[\d,]*(?:\.\d+)?)\s?(K|lakh|L|crore|Cr|M|B)?\b/i);
  if (!match || /[-−]/.test(value)) return null;
  const scale = { k: 1e3, l: 1e5, lakh: 1e5, cr: 1e7, crore: 1e7, m: 1e6, b: 1e9 }[match[2]?.toLowerCase() ?? ""] ?? 1;
  return Number(match[1].replace(/,/g, "")) * scale;
}

/** Cuts text around amounts and percentages so they can stand out, or be hidden. */
export function splitAmounts(text: string): Array<{ text: string; amount: boolean }> {
  return text
    .split(new RegExp(MONEY.source, "g"))
    .map((part, i) => ({ text: part, amount: i % 2 === 1 }))
    .filter((part) => part.text !== "");
}

/** True when every line of a written list is already on a card below it. */
export function rowsCovered(rows: ReplyParts["rows"], names: string[]): boolean {
  const known = new Set(names.map((name) => name.trim().toLowerCase()));
  return rows.length > 0 && rows.every((row) => known.has(row.label.toLowerCase()));
}
