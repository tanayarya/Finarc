import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { applyTxnToBalance } from "@/lib/finance/balances";
import { balancesAtCutoffs, type HistoryAccount, type HistoryTxn } from "@/lib/finance/history";
import { toMoney } from "@/lib/money";
import { classifyForAccount } from "@/lib/finance/ledger-effect";
import { Prisma } from "@prisma/client";
import { day, pick, rng } from "./helpers";

const D = (value: string) => new Prisma.Decimal(value);
const A: HistoryAccount = { id: "sav", type: "SAVINGS", openingBalance: D("10000") };
const B: HistoryAccount = { id: "cash", type: "CASH", openingBalance: D("500") };
const C: HistoryAccount = { id: "card", type: "CREDIT", openingBalance: D("0") };
const L: HistoryAccount = { id: "loan", type: "LOAN", openingBalance: D("200000") };
const ACCOUNTS = [A, B, C, L];

/** A transaction; amounts are written as strings and stored as exact decimals. */
const tx = (t: Partial<Omit<HistoryTxn, "amount">> & { type: HistoryTxn["type"]; amount: string }): HistoryTxn => ({
  accountId: null,
  fromAccountId: null,
  toAccountId: null,
  occurredAt: day(2026, 1, 1),
  ...t,
  amount: D(t.amount),
});

describe("account balances", () => {
  test("savings: income adds, spending and money sent out subtract", () => {
    let bal = toMoney(A.openingBalance);
    bal = applyTxnToBalance(A, bal, tx({ type: "INCOME", amount: "5000", accountId: "sav" }));
    bal = applyTxnToBalance(A, bal, tx({ type: "EXPENSE", amount: "1200.50", accountId: "sav" }));
    bal = applyTxnToBalance(A, bal, tx({ type: "TRANSFER", amount: "300", fromAccountId: "sav", toAccountId: "cash" }));
    bal = applyTxnToBalance(
      A,
      bal,
      tx({ type: "CREDIT_PAYMENT", amount: "999", fromAccountId: "sav", toAccountId: "card" }),
    );
    bal = applyTxnToBalance(
      A,
      bal,
      tx({ type: "LOAN_PAYMENT", amount: "1000", fromAccountId: "sav", toAccountId: "loan" }),
    );
    assert.equal(bal.toFixed(2), "11500.50");
  });

  test("credit card: charges add to what you owe; payments and refunds reduce it", () => {
    let owed = toMoney(0);
    owed = applyTxnToBalance(C, owed, tx({ type: "EXPENSE", amount: "2500", accountId: "card" }));
    owed = applyTxnToBalance(C, owed, tx({ type: "INCOME", amount: "200", accountId: "card" }));
    owed = applyTxnToBalance(
      C,
      owed,
      tx({ type: "CREDIT_PAYMENT", amount: "1000", fromAccountId: "sav", toAccountId: "card" }),
    );
    assert.equal(owed.toFixed(2), "1300.00");
  });

  test("loan: only payments into it reduce the principal", () => {
    let owed = toMoney(L.openingBalance);
    owed = applyTxnToBalance(
      L,
      owed,
      tx({ type: "LOAN_PAYMENT", amount: "15000", fromAccountId: "sav", toAccountId: "loan" }),
    );
    owed = applyTxnToBalance(L, owed, tx({ type: "EXPENSE", amount: "99", accountId: "sav" }));
    assert.equal(owed.toFixed(2), "185000.00");
  });

  test("a transaction never touches an account it doesn't name", () => {
    const bal = applyTxnToBalance(B, toMoney(500), tx({ type: "EXPENSE", amount: "70", accountId: "sav" }));
    assert.equal(bal.toFixed(2), "500.00");
  });
});

/** Random but valid transactions across the four accounts. */
function randomTxns(seed: number, count: number): HistoryTxn[] {
  const r = rng(seed);
  const out: HistoryTxn[] = [];
  for (let i = 0; i < count; i += 1) {
    const amount = (Math.round(r() * 500000) / 100).toFixed(2);
    const occurredAt = day(2026, 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28), Math.floor(r() * 24));
    const kind = pick(r, ["INCOME", "EXPENSE", "TRANSFER", "CREDIT_PAYMENT", "LOAN_PAYMENT"] as const);
    if (kind === "INCOME")
      out.push(tx({ type: kind, amount, occurredAt, accountId: pick(r, ["sav", "cash", "card"]) }));
    else if (kind === "EXPENSE")
      out.push(tx({ type: kind, amount, occurredAt, accountId: pick(r, ["sav", "cash", "card"]) }));
    else if (kind === "TRANSFER") {
      const [from, to] = r() < 0.5 ? ["sav", "cash"] : ["cash", "sav"];
      out.push(tx({ type: kind, amount, occurredAt, fromAccountId: from, toAccountId: to }));
    } else if (kind === "CREDIT_PAYMENT")
      out.push(tx({ type: kind, amount, occurredAt, fromAccountId: "sav", toAccountId: "card" }));
    else out.push(tx({ type: kind, amount, occurredAt, fromAccountId: pick(r, ["sav", "cash"]), toAccountId: "loan" }));
  }
  return out;
}

describe("balance history (one pass) matches replaying everything per point", () => {
  for (const seed of [1, 7, 42, 2026]) {
    test(`seed ${seed}`, () => {
      const txns = randomTxns(seed, 400);
      const cutoffs = Array.from({ length: 12 }, (_, m) => new Date(2026, m + 1, 0, 23, 59, 59, 999));
      const fast = balancesAtCutoffs(
        ACCOUNTS,
        [...txns].sort(() => 0.5 - Math.random()),
        cutoffs,
      );
      cutoffs.forEach((cutoff, i) => {
        for (const account of ACCOUNTS) {
          let slow = toMoney(account.openingBalance);
          for (const t of txns) if (t.occurredAt <= cutoff) slow = applyTxnToBalance(account, slow, t);
          assert.equal(
            fast[i].get(account.id)!.toFixed(2),
            slow.toFixed(2),
            `${account.id} at ${cutoff.toISOString()}`,
          );
        }
      });
    });
  }
});

describe("the browser ledger mirrors the server ledger", () => {
  test("same balance effect for every transaction and account", () => {
    const txns = randomTxns(99, 600);
    for (const t of txns) {
      for (const account of ACCOUNTS) {
        const server = applyTxnToBalance(account, toMoney(0), t).toNumber();
        const client = classifyForAccount(account as never, { ...t, amount: t.amount.toString() } as never)?.delta ?? 0;
        assert.ok(Math.abs(server - client) < 0.005, `${t.type} on ${account.id}: server ${server}, client ${client}`);
      }
    }
  });

  test("dues get their own buckets with the same effect", () => {
    const lend = { type: "EXPENSE", amount: "3445", accountId: "sav", dueId: "d1" } as const;
    const back = { type: "INCOME", amount: "3445", accountId: "sav", dueId: "d1" } as const;
    assert.deepEqual(classifyForAccount({ id: "sav", type: "SAVINGS" }, lend), { bucket: "duesOut", delta: -3445 });
    assert.deepEqual(classifyForAccount({ id: "sav", type: "SAVINGS" }, back), { bucket: "duesIn", delta: 3445 });
  });
});
