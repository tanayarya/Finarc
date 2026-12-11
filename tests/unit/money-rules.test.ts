import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { flowOf, summariseFlows } from "@/lib/finance/analytics";

const savings = { type: "SAVINGS" };
const card = { type: "CREDIT" };

describe("income and spending rules", () => {
  test("income on a bank account counts; on a credit card it is a refund", () => {
    assert.equal(flowOf({ type: "INCOME", amount: 100, account: savings }), "income");
    assert.equal(flowOf({ type: "INCOME", amount: 100, account: card }), null);
  });

  test("expenses count, whether paid by bank or card", () => {
    assert.equal(flowOf({ type: "EXPENSE", amount: 50, account: savings }), "expense");
    assert.equal(flowOf({ type: "EXPENSE", amount: 50, account: card }), "expense");
  });

  test("investment flows are neither income nor spending", () => {
    assert.equal(flowOf({ type: "EXPENSE", amount: 5000, account: savings, trade: { id: "t1" } }), null);
    assert.equal(flowOf({ type: "INCOME", amount: 120, account: savings, trade: { id: "t2" } }), null);
  });

  test("money lent or borrowed (and repaid) is neither", () => {
    const links = new Map([
      ["lend", "due1"],
      ["back", "due1"],
    ]);
    assert.equal(flowOf({ id: "lend", type: "EXPENSE", amount: 3445, account: savings }, links), null);
    assert.equal(flowOf({ id: "back", type: "INCOME", amount: 3445, account: savings }, links), null);
    assert.equal(flowOf({ id: "food", type: "EXPENSE", amount: 40, account: savings }, links), "expense");
  });

  test("transfers and card or loan payments only move money", () => {
    for (const type of ["TRANSFER", "CREDIT_PAYMENT", "LOAN_PAYMENT"]) {
      assert.equal(flowOf({ type, amount: 1000, account: null }), null);
    }
  });
});

describe("savings rate", () => {
  test("is net divided by income", () => {
    const totals = summariseFlows([
      { type: "INCOME", amount: "88170.00", account: savings },
      { type: "EXPENSE", amount: "20000.00", account: savings },
      { type: "EXPENSE", amount: "5000.50", account: card },
      { type: "INCOME", amount: "300", account: card }, // refund: ignored
      { type: "EXPENSE", amount: "10000", account: savings, trade: { id: "sip" } }, // investment: ignored
    ]);
    assert.equal(totals.income.toFixed(2), "88170.00");
    assert.equal(totals.expense.toFixed(2), "25000.50");
    assert.equal(totals.net.toFixed(2), "63169.50");
    assert.ok(Math.abs(totals.savingsRate - 63169.5 / 88170) < 1e-12);
  });

  test("is zero without income, and negative when spending exceeds income", () => {
    assert.equal(summariseFlows([{ type: "EXPENSE", amount: 10, account: savings }]).savingsRate, 0);
    const over = summariseFlows([
      { type: "INCOME", amount: 1000, account: savings },
      { type: "EXPENSE", amount: 1500, account: savings },
    ]);
    assert.equal(over.savingsRate, -0.5);
  });

  test("uses exact decimal arithmetic (no floating point drift)", () => {
    const rows = Array.from({ length: 10 }, () => ({ type: "EXPENSE", amount: "0.10", account: savings }));
    assert.equal(summariseFlows(rows).expense.toFixed(2), "1.00");
  });
});
