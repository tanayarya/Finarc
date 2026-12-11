import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { buildCashflow, type CashflowRow } from "@/lib/finance/cashflow";

const bank = { name: "HDFC", type: "SAVINGS" };
const card = { name: "Amex", type: "CREDIT" };
let n = 0;
const row = (r: Partial<CashflowRow> & Pick<CashflowRow, "type" | "amount">): CashflowRow => ({
  id: `t${(n += 1)}`,
  category: null,
  account: bank,
  toAccount: null,
  trade: null,
  ...r,
});

describe("cash-flow buckets", () => {
  const salary = row({ type: "INCOME", amount: "100000", category: { name: "Salary", kind: "INCOME" } });
  const rows: CashflowRow[] = [
    salary,
    row({ type: "INCOME", amount: "5000", category: null }),
    row({ type: "INCOME", amount: "250", account: card }), // card refund: not income
    row({ type: "EXPENSE", amount: "12000", category: { name: "Rent", kind: "EXPENSE" } }),
    row({ type: "EXPENSE", amount: "3000", account: card, category: { name: "Food", kind: "EXPENSE" } }),
    row({ type: "CREDIT_PAYMENT", amount: "8000", account: null, toAccount: card }),
    row({ type: "LOAN_PAYMENT", amount: "15000", account: null, toAccount: { name: "Home loan", type: "LOAN" } }),
    row({
      type: "EXPENSE",
      amount: "10000",
      trade: { action: "SIP_BUY", holding: { name: "Index fund", type: "MUTUAL_FUND", assetClass: "MUTUAL_FUND" } },
    }),
    row({
      type: "INCOME",
      amount: "700",
      trade: { action: "DIVIDEND", holding: { name: "ITC", type: "STOCK", assetClass: "STOCKS_INDIA" } },
    }),
    row({ type: "TRANSFER", amount: "20000", account: null }),
  ];
  const lent = row({ type: "EXPENSE", amount: "3445" });
  const borrowed = row({ type: "INCOME", amount: "9000" });
  const links = new Map([
    [lent.id, "due-a"],
    [borrowed.id, "due-b"],
  ]);
  const flow = buildCashflow([...rows, lent, borrowed], links);

  test("income counts bank income only (no refunds, payouts or money borrowed)", () => {
    assert.equal(flow.summary.income, 105000);
  });

  test("spending, debt payments and investments land in their own buckets", () => {
    assert.equal(flow.summary.expenses, 15000);
    assert.equal(flow.summary.debt, 23000);
    assert.equal(flow.summary.investments, 10000);
  });

  test("kept = income − spending − debt − investments", () => {
    assert.equal(flow.summary.retained, 105000 - 15000 - 23000 - 10000);
  });

  test("what flows into the hub equals what flows out of it", () => {
    const hub = flow.nodes.findIndex((x) => x.name === "Available cash");
    const sum = (pred: (l: (typeof flow.links)[number]) => boolean) =>
      flow.links.filter(pred).reduce((s, l) => s + l.value, 0);
    assert.equal(
      sum((l) => l.target === hub),
      sum((l) => l.source === hub),
    );
  });

  test("uncategorised income is shown as other income, and sources add up", () => {
    const names = flow.nodes.filter((x) => x.type === "income").map((x) => x.name);
    assert.ok(names.includes("Salary") && names.includes("Other income"));
    const incomeHub = flow.nodes.findIndex((x) => x.name === "Income" && x.type === "income");
    const into = flow.links.filter((l) => l.target === incomeHub).reduce((s, l) => s + l.value, 0);
    assert.equal(into, flow.summary.income);
  });

  test("kept never goes below zero when outgoings exceed income", () => {
    const short = buildCashflow([row({ type: "INCOME", amount: "1000" }), row({ type: "EXPENSE", amount: "4000" })]);
    assert.equal(short.summary.retained, 0);
  });
});
