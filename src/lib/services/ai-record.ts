import { numbersIn } from "@/lib/ai-check";
import { financeDayKey } from "@/lib/finance/dates";
import { formatCurrency } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import type { Tool } from "@/lib/services/ai-talk";
import type { Refs } from "@/lib/services/record-refs";
import { createTransaction, deleteTransaction, moveTransactionToAccount, updateTransaction } from "@/lib/services/transactions";
import { matchByName } from "@/lib/telegram/add-command";

/**
 * Recording by telling the assistant: "250 coffee, HDFC card". It saves at once,
 * through the same rules as the form, and the entry can be undone or changed.
 * Nothing asks first, so the limits sit here rather than in the instructions.
 */

type Kind = "EXPENSE" | "INCOME" | "TRANSFER" | "CREDIT_PAYMENT" | "LOAN_PAYMENT";
const KINDS: Kind[] = ["EXPENSE", "INCOME", "TRANSFER", "CREDIT_PAYMENT", "LOAN_PAYMENT"];

const MOST_AT_ONCE = 10;
/** A day further back than this is more likely a misread year. */
const OLDEST_DAYS = 400;

const DAY_WORDS =
  /\b(today|yesterday|tomorrow|ago|last|this morning|tonight|aaj|kal|parso\w*|jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sept?(ember)?|oct(ober)?|nov(ember)?|dec(ember)?|(mon|tues?|wednes|thurs?|fri|satur|sun)(day)?|\d{1,2}(st|nd|rd|th)|\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i;

/** True when the person named a day. Without one it is today, whatever the model made of it. */
export const namesADay = (text: string) => DAY_WORDS.test(text);

/** Whether the person wrote this amount. The assistant records what it was told, never a figure of its own. */
export function wroteAmount(said: string[], amount: number) {
  return said.some((text) => numbersIn(text).some((n) => Math.abs(n.value - amount) < 0.005));
}

export interface RecordContext {
  /** What the person wrote in this talk, newest last. */
  said: string[];
  /** Entries recorded earlier in this talk: the only ones that may be changed. */
  earlier: string[];
  refs: Refs;
  currency: string;
  defaultAccountId: string;
  onRecorded: (id: string) => void;
  onChanged: (id: string) => void;
}

const text = (args: Record<string, unknown>, key: string) => {
  const value = args[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
};

export function buildRecordTools(ctx: RecordContext): Tool[] {
  const { refs, currency } = ctx;
  const accounts = [...refs.accounts.values()].filter((a) => !a.archived);
  const categories = [...refs.categories.values()].filter((c) => !c.archived);
  const names = (kind: "EXPENSE" | "INCOME") => categories.filter((c) => c.kind === kind).map((c) => c.name).join(", ");
  const recorded = new Map<string, string>();
  const lastSaid = ctx.said[ctx.said.length - 1] ?? "";

  const account = (asked: string, fits: (type: string) => boolean) => {
    const usable = accounts.filter((a) => fits(a.type));
    const { match, ambiguous } = matchByName(usable, asked);
    if (match) return match;
    throw new Error(
      ambiguous.length > 0
        ? `"${asked}" could be ${ambiguous.map((a) => a.name).join(" or ")}. Ask which.`
        : `No account called "${asked}" can be used for this. There are: ${usable.map((a) => a.name).join(", ")}`,
    );
  };
  const category = (asked: string, kind: Kind) => {
    const fitting = categories.filter((c) => c.kind === kind);
    return fitting.find((c) => c.name.toLowerCase() === asked.toLowerCase()) ?? matchByName(fitting, asked).match ?? null;
  };
  const amountFrom = (value: unknown) => {
    const amount = Math.round(Number(value) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("The amount is missing. Ask for it.");
    // Earlier messages count too: "250 coffee", "From which account?", "HDFC".
    if (!wroteAmount(ctx.said.slice(-4), amount)) throw new Error(`The user didn't write ${amount}. Ask for the exact amount in figures.`);
    return amount.toFixed(2);
  };
  const dayFrom = (value: string | null) => {
    const now = new Date();
    if (!value || !ctx.said.slice(-4).some(namesADay) || value === financeDayKey(now)) return now;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+05:30`) : new Date(NaN);
    if (Number.isNaN(day.getTime())) throw new Error("The day must look like 2026-04-01");
    if (day > now) throw new Error("That day hasn't come yet. Entries are for money that has already moved.");
    if (now.getTime() - day.getTime() > OLDEST_DAYS * 86_400_000) throw new Error("That is over a year ago. Ask the user to check the date.");
    return day;
  };
  const shown = async (id: string) => {
    const t = await prisma.transaction.findUnique({ where: { id } });
    if (!t) throw new Error("That entry is already gone");
    const name = (key: string | null) => (key ? refs.accounts.get(key)?.name : undefined);
    return {
      id,
      type: t.type.toLowerCase(),
      amount: formatCurrency(t.amount, currency),
      description: t.description,
      category: t.categoryId ? refs.categories.get(t.categoryId)?.name : undefined,
      account: name(t.accountId),
      from: name(t.fromAccountId),
      to: name(t.toAccountId),
      day: financeDayKey(t.occurredAt),
    };
  };

  const record: Tool = {
    name: "record_transaction",
    writes: true,
    description:
      "Saves money the user says has moved, at once. One call for each entry. Only for something that happened, never for a question, a plan or an example.",
    parameters: {
      type: "object",
      properties: {
        type: {
          type: "string",
          enum: KINDS,
          description: "TRANSFER between own accounts, CREDIT_PAYMENT to pay a card's bill, LOAN_PAYMENT to pay off a loan",
        },
        amount: { type: "number", description: "Exactly as the user wrote it" },
        description: { type: "string", description: "What it was, short: Coffee, Uber to airport" },
        category: {
          type: "string",
          description: `The closest one. Spending: ${names("EXPENSE")}. Income: ${names("INCOME")}. Leave out when none fits`,
        },
        account: {
          type: "string",
          description: "Full account name from the data that paid or received it. Leave out when the user named none",
        },
        to_account: { type: "string", description: "Where it went, for a transfer or a payment" },
        day: { type: "string", description: "YYYY-MM-DD, only when the user named a day" },
      },
      required: ["type", "amount"],
    },
    run: async (args) => {
      const type = text(args, "type") as Kind;
      if (!KINDS.includes(type)) throw new Error("Unknown type");
      const amount = amountFrom(args.amount);
      const description = text(args, "description")?.slice(0, 200) ?? null;
      const key = [type, amount, description?.toLowerCase(), text(args, "account")?.toLowerCase(), text(args, "day")].join("|");
      // Asked for twice in one go is one entry, unless the user wrote it twice.
      const before = recorded.get(key);
      const written = numbersIn(lastSaid).filter((n) => Math.abs(n.value - Number(amount)) < 0.005).length;
      if (before && written < 2) return { already_saved: true, ...(await shown(before)) };
      if (recorded.size >= MOST_AT_ONCE) throw new Error(`Only ${MOST_AT_ONCE} entries at a time. Tell the user which are left.`);

      const spends = type !== "INCOME";
      const source = (kind: string) =>
        type === "INCOME" ? kind !== "LOAN" : type === "EXPENSE" ? ["SAVINGS", "CASH", "CREDIT"].includes(kind) : ["SAVINGS", "CASH"].includes(kind) || (type === "TRANSFER" && kind === "INVESTMENT");
      const asked = text(args, "account");
      const fallback = refs.accounts.get(ctx.defaultAccountId);
      const main = asked ? account(asked, source) : fallback && !fallback.archived && source(fallback.type) ? fallback : null;
      if (!main) throw new Error(`Ask which account ${spends ? "paid" : "received it"}: no default account is set that fits.`);

      const occurredAt = dayFrom(text(args, "day"));
      const moves = type === "TRANSFER" || type === "CREDIT_PAYMENT" || type === "LOAN_PAYMENT";
      const target = text(args, "to_account");
      if (moves && !target) throw new Error("Ask which account it went to.");
      const fits = { TRANSFER: ["SAVINGS", "CASH", "INVESTMENT"], CREDIT_PAYMENT: ["CREDIT"], LOAN_PAYMENT: ["LOAN"] };
      const to = moves ? account(target!, (kind) => fits[type].includes(kind)) : null;
      const wanted = text(args, "category");

      const created = await createTransaction({
        type,
        amount,
        occurredAt,
        description,
        ...(to ? { fromAccountId: main.id, toAccountId: to.id } : { accountId: main.id }),
        categoryId: !moves && wanted ? (category(wanted, type)?.id ?? null) : null,
      });
      recorded.set(before ? `${key}|${recorded.size}` : key, created.id);
      ctx.onRecorded(created.id);
      return { saved: true, ...(await shown(created.id)), ...(asked ? {} : { note: "Used the default account" }) };
    },
  };
  if (ctx.earlier.length === 0) return [record];

  return [
    record,
    {
      name: "change_entry",
      writes: true,
      description:
        "Corrects or removes an entry recorded earlier in this talk, when the user says so: \"make it 300\", \"that was SBI\", \"remove that\". Give only what changes.",
      parameters: {
        type: "object",
        properties: {
          entry: { type: "string", enum: ctx.earlier, description: "Its id, from the note after the answer that recorded it" },
          remove: { type: "boolean" },
          amount: { type: "number" },
          description: { type: "string" },
          category: { type: "string" },
          account: { type: "string" },
          day: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["entry"],
      },
      run: async (args) => {
        const id = text(args, "entry") ?? "";
        if (!ctx.earlier.includes(id)) throw new Error("Only entries recorded in this talk can be changed here. Others can be edited in Transactions.");
        const entry = await prisma.transaction.findUnique({ where: { id } });
        if (!entry) throw new Error("That entry is already gone");
        if (args.remove === true) {
          const gone = await shown(id);
          await deleteTransaction(id);
          ctx.onChanged(id);
          return { removed: true, ...gone };
        }
        const [newAccount, newCategory] = [text(args, "account"), text(args, "category")];
        const found = newCategory ? category(newCategory, entry.type) : null;
        if (newCategory && !found) throw new Error(`No category called "${newCategory}" fits. There are: ${names(entry.type === "INCOME" ? "INCOME" : "EXPENSE")}`);
        const changes = {
          ...(args.amount === undefined ? {} : { amount: amountFrom(args.amount) }),
          ...(text(args, "description") ? { description: text(args, "description")!.slice(0, 200) } : {}),
          ...(text(args, "day") ? { occurredAt: dayFrom(text(args, "day")) } : {}),
          ...(found ? { categoryId: found.id } : {}),
        };
        // The account first: moving it checks that the new one can pay.
        if (newAccount) {
          const kinds = entry.type === "INCOME" ? ["SAVINGS", "CASH", "CREDIT", "INVESTMENT"] : ["SAVINGS", "CASH", "CREDIT"];
          await moveTransactionToAccount(id, account(newAccount, (kind) => kinds.includes(kind)).id);
        }
        if (Object.keys(changes).length > 0) await updateTransaction(id, changes);
        ctx.onChanged(id);
        return { changed: true, ...(await shown(id)) };
      },
    },
  ];
}
