import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cardsForQuestion, readReply, rowsCovered, shapeReply, splitAmounts } from "@/lib/ai-cards";

describe("Assistant answers", () => {
  test("the SHOW line picks the cards and never reaches the reader", () => {
    assert.deepEqual(readReply("You are over on one budget.\nSHOW: budgets, spending", "hi"), {
      reply: "You are over on one budget.",
      cards: ["budgets", "spending"],
    });
    assert.deepEqual(readReply("Hello.\n**SHOW: none**", "budget?").cards, []);
    assert.deepEqual(readReply("Ok.\nshow: spending, made-up, cards, networth", "x").cards, ["spending", "cards"]);
  });

  test("without a SHOW line the question decides", () => {
    assert.deepEqual(readReply("You have two.", "How are my budgets?").cards, ["budgets"]);
    assert.deepEqual(cardsForQuestion("Where did my money go?"), ["spending"]);
    assert.deepEqual(cardsForQuestion("What's due next?"), ["upcoming"]);
    assert.deepEqual(cardsForQuestion("What am I worth?"), ["networth"]);
    assert.deepEqual(cardsForQuestion("Tell me a joke"), []);
  });

  test("a mention of 'show' inside the answer is left alone", () => {
    const text = "Your cards show ₹5,000 owed.";
    assert.equal(readReply(text, "x").reply, text);
  });

  test("shape: first sentence leads, lists become rows, markdown goes", () => {
    assert.deepEqual(shapeReply("**You spent ₹1,250.50 on food.** That is up 12%.\n- Groceries: ₹900\n- Dining: ₹350.50\n"), {
      lead: "You spent ₹1,250.50 on food.",
      notes: ["That is up 12%."],
      rows: [
        { label: "Groceries", value: "₹900" },
        { label: "Dining", value: "₹350.50" },
      ],
    });
    assert.equal(shapeReply("Rs. 500 is due on Rent.").lead, "Rs. 500 is due on Rent.");
    assert.deepEqual(shapeReply("Net worth: ₹5L"), { lead: "Net worth: ₹5L", notes: [], rows: [] });
    assert.deepEqual(shapeReply(""), { lead: "", notes: [], rows: [] });
  });

  test("amounts are found whole, in any order, and text survives intact", () => {
    const text = "Up 4.5% to ₹1,10,000.63, or $2.5K, plus INR 300 on 28 Dec.";
    const parts = splitAmounts(text);
    assert.deepEqual(parts.filter((p) => p.amount).map((p) => p.text), ["4.5%", "₹1,10,000.63", "$2.5K", "INR 300"]);
    assert.equal(parts.map((p) => p.text).join(""), text);
  });

  test("a written list is dropped only when the card shows every line of it", () => {
    const rows = [
      { label: "HSBC Platinum", value: "₹11,002" },
      { label: "SBI Cashback", value: "₹2,630" },
    ];
    assert.equal(rowsCovered(rows, ["SBI Cashback", "hsbc platinum", "BOB"]), true);
    assert.equal(rowsCovered(rows, ["SBI Cashback"]), false);
    assert.equal(rowsCovered([], ["SBI Cashback"]), false);
  });
});
