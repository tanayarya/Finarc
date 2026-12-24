import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { exceedsBalance, insufficientBalanceMessage } from "@/lib/finance/funds";

describe("spending more than an account holds", () => {
  test("bank, cash and investment accounts can't go below zero", () => {
    for (const type of ["SAVINGS", "CASH", "INVESTMENT"] as const) {
      assert.equal(exceedsBalance(type, 1000, 1000.01), true);
      assert.equal(exceedsBalance(type, 1000, 1000), false);
      assert.equal(exceedsBalance(type, 0, 1), true);
    }
  });

  test("cards and loans are not limited by a balance", () => {
    assert.equal(exceedsBalance("CREDIT", 0, 5000), false);
    assert.equal(exceedsBalance("LOAN", 0, 5000), false);
  });

  test("an empty or reduced amount is always allowed, even from an overdrawn account", () => {
    assert.equal(exceedsBalance("SAVINGS", -500, 0), false);
    assert.equal(exceedsBalance("SAVINGS", -500, -100), false);
  });

  test("float noise does not block spending the whole balance", () => {
    assert.equal(exceedsBalance("SAVINGS", 0.3, 0.1 + 0.2), false);
  });

  test("the message names what is available", () => {
    assert.match(insufficientBalanceMessage("₹1,000"), /more than the available balance.*₹1,000/);
  });
});
