/**
 * `/add` for the Telegram bot: a quick, deterministic way to record money
 * without the AI parser.
 *
 *   /add 450 food                  → expense ₹450, category Food, default account
 *   /add 450 food lunch with team  → same, with a description
 *   /add 1,200 fuel from hdfc      → paid from the account matching "hdfc"
 *   /add 2.5k shopping yesterday   → ₹2,500, dated yesterday
 *   /add income 5000 freelance     → income (also: /add +5000 freelance)
 */

export interface AddCommand {
  type: "EXPENSE" | "INCOME";
  amount: number;
  /** Words after the amount and before "from …", category first. */
  words: string[];
  /** Account words after "from"/"via"/"using" (or "in"/"into"/"to" for income). */
  accountQuery: string | null;
  /** 0 for today, 1 for yesterday. */
  daysAgo: number;
}

export const ADD_USAGE =
  "Add a transaction:\n" +
  "  /add 450 food\n" +
  "  /add 450 food lunch with team\n" +
  "  /add 1200 fuel from HDFC\n" +
  "  /add 2.5k shopping yesterday\n" +
  "  /add income 5000 freelance";

const AMOUNT = /^\+?(?:₹|rs\.?|inr)?(\d[\d,]*(?:\.\d{1,2})?)(k|l)?$/i;

/**
 * "450", "1,200", "2.5k", "1L", "₹450", "+5000" → the amount. null when the
 * token isn't an amount at all; an error when it is one but can't be used.
 */
export function parseAmountToken(
  token: string | undefined,
): { amount: number } | { error: string } | null {
  const match = token?.match(AMOUNT);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ""));
  const scale =
    match[2]?.toLowerCase() === "k"
      ? 1_000
      : match[2]?.toLowerCase() === "l"
        ? 100_000
        : 1;
  const amount = Math.round(base * scale * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0)
    return { error: "The amount has to be more than zero." };
  if (amount > 1_000_000_000)
    return { error: "That amount looks too large. Check it and try again." };
  return { amount };
}

export function isAddCommand(text: string) {
  return /^\/add(?:@\w+)?(?:\s|$)/i.test(text.trim());
}

export function parseAddCommand(text: string): AddCommand | { error: string } {
  const body = text
    .trim()
    .replace(/^\/add(?:@\w+)?/i, "")
    .trim();
  if (!body) return { error: ADD_USAGE };

  let tokens = body.split(/\s+/);
  let type: AddCommand["type"] = "EXPENSE";
  if (/^(income|in|received|got)$/i.test(tokens[0])) {
    type = "INCOME";
    tokens = tokens.slice(1);
  }
  if (tokens[0]?.startsWith("+")) type = "INCOME";

  const parsedAmount = parseAmountToken(tokens[0]);
  if (parsedAmount === null)
    return {
      error: `Start with the amount, for example "/add 450 food".\n\n${ADD_USAGE}`,
    };
  if ("error" in parsedAmount) return parsedAmount;
  const amount = parsedAmount.amount;
  tokens = tokens.slice(1);

  let daysAgo = 0;
  tokens = tokens.filter((t) => {
    if (/^yesterday$/i.test(t)) {
      daysAgo = 1;
      return false;
    }
    return !/^today$/i.test(t);
  });

  // Money goes out "from" an account and comes "in"/"into" one ("from" on income names the payer).
  const keywords =
    type === "INCOME" ? /^(in|into|to|via|using)$/i : /^(from|via|using)$/i;
  // The keyword can come first ("/add 300 from hdfc") but must be followed by a name.
  const at = tokens.findIndex(
    (t, i) => i < tokens.length - 1 && keywords.test(t),
  );
  const accountQuery =
    at >= 0
      ? tokens
          .slice(at + 1)
          .join(" ")
          .trim() || null
      : null;
  // Leading filler ("/add 300 on food", "/add 300 for fuel") isn't part of the category.
  const words = at >= 0 ? tokens.slice(0, at) : tokens;
  while (words.length && /^(for|on|at)$/i.test(words[0])) words.shift();

  return { type, amount, words, accountQuery, daysAgo };
}

/* ── Fuzzy name matching ──────────────────────────────────────────────────── */

const norm = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Best match for `query` among `items` by name: exact, then starts-with, then
 * contains, then every word contained. Several equally good matches → ambiguous.
 */
export function matchByName<T extends { name: string }>(
  items: T[],
  query: string,
) {
  const q = norm(query);
  if (!q) return { match: null as T | null, ambiguous: [] as T[] };
  const words = q.split(" ");
  const tiers: Array<(name: string) => boolean> = [
    (n) => n === q,
    (n) => n.startsWith(q),
    (n) => n.split(" ").some((w) => w.startsWith(q)),
    (n) => n.includes(q),
    (n) => words.every((w) => n.includes(w)),
  ];
  for (const test of tiers) {
    const hits = items.filter((item) => test(norm(item.name)));
    if (hits.length === 1) return { match: hits[0], ambiguous: [] };
    if (hits.length > 1) return { match: null, ambiguous: hits };
  }
  return { match: null, ambiguous: [] };
}

/**
 * Split the words after the amount into a category (the longest leading run of
 * up to three words that names one) and the description (the rest).
 */
export function splitCategory<T extends { name: string }>(
  categories: T[],
  words: string[],
) {
  for (let take = Math.min(3, words.length); take >= 1; take -= 1) {
    const { match } = matchByName(categories, words.slice(0, take).join(" "));
    if (match)
      return { category: match, description: words.slice(take).join(" ") };
  }
  return { category: null as T | null, description: words.join(" ") };
}
