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
  investments: "portfolio value and profit",
} as const;

export type AICard = keyof typeof AI_CARDS;
const NAMES = Object.keys(AI_CARDS) as AICard[];
const MAX = 2;

/** Added to the system prompt so the model ends with "SHOW: budgets". */
export const CARD_RULE = `- End with one extra line in exactly this form: SHOW: name\n  Pick 1 or 2 names (comma separated) for the charts that fit the answer: ${NAMES.map(
  (name) => `${name} (${AI_CARDS[name]})`,
).join(", ")}. Write SHOW: none when no chart fits`;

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

/** Best guess from the question, for models that skip the SHOW line and for when the AI can't be reached. */
export function cardsForQuestion(question: string): AICard[] {
  return KEYWORDS.filter(([, words]) => words.test(question))
    .map(([name]) => name)
    .slice(0, MAX);
}

/** Splits the model's reply into what to say and which cards to draw. */
export function readReply(raw: string, question: string): { reply: string; cards: AICard[] } {
  const match = raw.match(/^[\s*_[(]*SHOW\s*:\s*(.*)$/im);
  if (!match) return { reply: raw.trim(), cards: cardsForQuestion(question) };
  const asked: string[] = match[1].toLowerCase().match(/[a-z]+/g) ?? [];
  const cards = NAMES.filter((name) => asked.includes(name)).sort((a, b) => asked.indexOf(a) - asked.indexOf(b));
  return { reply: raw.replace(match[0], "").trim(), cards: cards.slice(0, MAX) };
}

export interface ReplyParts {
  /** The first sentence: the answer itself. */
  lead: string;
  /** Anything after it. */
  notes: string[];
  /** "Groceries: ₹12,000" lines, shown as a table. */
  rows: Array<{ label: string; value: string }>;
}

/** Drops markdown the model was told not to use, and finds the shape in what is left. */
export function shapeReply(text: string): ReplyParts {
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
    const pair = line.match(/^([^:]{2,42}):\s*(.{1,40})$/);
    if (pair && /\d/.test(pair[2])) rows.push({ label: pair[1].trim(), value: pair[2].replace(/[.;,]$/, "").trim() });
    else prose.push(line);
  }
  // One pair alone reads better as a sentence than as a table.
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
