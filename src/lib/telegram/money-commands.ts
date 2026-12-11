import { parseAmountToken } from "@/lib/telegram/add-command";

/**
 * Parsers for the bot's money-moving commands. Pure functions: matching names
 * to accounts and people happens in the webhook, against the database.
 *
 *   /transfer 5000 hdfc to cash        → move money between your accounts
 *   /paycard amex                      → pay what's left on Amex's last statement
 *   /paycard 5000 amex from hdfc       → pay a set amount
 *   /lent 500 to Ravi for dinner       → Ravi owes you 500
 *   /got 500 from Ravi                 → Ravi paid you back (all of it if no amount)
 *   /borrowed 2000 from Asha           → you owe Asha 2000
 *   /repaid 2000 to Asha               → you paid Asha back
 */

export const TRANSFER_USAGE =
  "Move money between accounts:\n" +
  "  /transfer 5000 HDFC to Cash\n" +
  "  /transfer 2k from SBI to HDFC\n" +
  "To a card it records a card payment, to a loan a loan payment.";

export const PAYCARD_USAGE =
  "Pay a credit card:\n" +
  "  /paycard Amex  (pays what's left on the last statement)\n" +
  "  /paycard 5000 Amex from HDFC";

export const DUE_USAGE =
  "Money between you and someone:\n" +
  "  /lent 500 to Ravi for dinner\n" +
  "  /got 500 from Ravi  (Ravi paid you back)\n" +
  "  /borrowed 2000 from Asha\n" +
  "  /repaid 2000 to Asha  (you paid Asha back)\n" +
  'Add "from HDFC" (or "in HDFC" for /borrowed) to pick the account.';

export type DueCommandName = "lent" | "got" | "borrowed" | "repaid";

/** "/Transfer@FinarcBot 500 x" → { name: "transfer", args: ["500", "x"] } */
export function splitCommand(text: string) {
  const match = text.trim().match(/^\/([a-z_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!match) return null;
  return {
    name: match[1].toLowerCase(),
    args: (match[2] ?? "").trim().split(/\s+/).filter(Boolean),
  };
}

const joined = (words: string[]) => words.join(" ").trim() || null;

export function parseTransfer(
  args: string[],
): { amount: number; fromQuery: string; toQuery: string } | { error: string } {
  const amount = parseAmountToken(args[0]);
  if (!amount) return { error: TRANSFER_USAGE };
  if ("error" in amount) return amount;
  let rest = args.slice(1);
  if (/^from$/i.test(rest[0] ?? "")) rest = rest.slice(1);
  const to = rest.findIndex((w, i) => i > 0 && /^(to|into)$/i.test(w));
  if (to < 0 || to === rest.length - 1) return { error: TRANSFER_USAGE };
  return {
    amount: amount.amount,
    fromQuery: joined(rest.slice(0, to))!,
    toQuery: joined(rest.slice(to + 1))!,
  };
}

export function parsePayCard(
  args: string[],
):
  | {
      amount: number | null;
      cardQuery: string | null;
      fromQuery: string | null;
    }
  | { error: string } {
  let rest = args;
  let amount: number | null = null;
  const parsed = parseAmountToken(rest[0]);
  if (parsed && "error" in parsed) return parsed;
  if (parsed) {
    amount = parsed.amount;
    rest = rest.slice(1);
  }
  const from = rest.findIndex(
    (w, i) => i < rest.length - 1 && /^(from|via|using)$/i.test(w),
  );
  const cardWords = from >= 0 ? rest.slice(0, from) : rest;
  while (cardWords.length && /^(for|on|my|the)$/i.test(cardWords[0]))
    cardWords.shift();
  return {
    amount,
    cardQuery: joined(cardWords),
    fromQuery: from >= 0 ? joined(rest.slice(from + 1)) : null,
  };
}

/**
 * Person first, then an optional "for <note>" and an optional account
 * ("from <account>", or "in <account>" for /borrowed where "from" names the person).
 * /got and /repaid may leave out the amount to settle the whole thing.
 */
export function parseDue(
  name: DueCommandName,
  args: string[],
):
  | {
      amount: number | null;
      person: string;
      note: string | null;
      accountQuery: string | null;
    }
  | { error: string } {
  let rest = args;
  let amount: number | null = null;
  const parsed = parseAmountToken(rest[0]);
  if (parsed && "error" in parsed) return parsed;
  if (parsed) {
    amount = parsed.amount;
    rest = rest.slice(1);
  } else if (name === "lent" || name === "borrowed") {
    return { error: `Start with the amount.\n\n${DUE_USAGE}` };
  }

  const personWord = name === "lent" || name === "repaid" ? /^to$/i : /^from$/i;
  if (personWord.test(rest[0] ?? "")) rest = rest.slice(1);

  // Only creating a due picks an account; repayments go back to the due's own account.
  let accountQuery: string | null = null;
  if (name === "lent" || name === "borrowed") {
    const accountWord =
      name === "lent" ? /^(from|via|using)$/i : /^(in|into|to|via|using)$/i;
    const at = rest.findIndex(
      (w, i) => i > 0 && i < rest.length - 1 && accountWord.test(w),
    );
    if (at >= 0) {
      accountQuery = joined(rest.slice(at + 1));
      rest = rest.slice(0, at);
    }
  }

  const forAt = rest.findIndex((w, i) => i > 0 && /^for$/i.test(w));
  const person = joined(forAt >= 0 ? rest.slice(0, forAt) : rest);
  const note = forAt >= 0 ? joined(rest.slice(forAt + 1)) : null;
  if (!person)
    return {
      error: `Say who, for example "/${name} 500 ${name === "lent" || name === "repaid" ? "to" : "from"} Ravi".\n\n${DUE_USAGE}`,
    };
  if (person.length > 100) return { error: "That name is too long." };
  return { amount, person, note, accountQuery };
}
