import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { amountOf, cardsForQuestion, readReply, rowsCovered, shapeReply, splitAmounts } from "@/lib/ai-cards";

describe("Assistant answers", () => {
  test("the SHOW line picks the cards and never reaches the reader", () => {
    assert.deepEqual(readReply("You are over on one budget.\nSHOW: budgets, spending", "hi"), {
      reply: "You are over on one budget.",
      cards: ["budgets", "spending"],
      next: [],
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

  test("asking for one thing only never brings a chart that shows more", () => {
    assert.deepEqual(readReply("₹5.\nSHOW: investments", "Only the invested amount, no returns").cards, []);
    assert.deepEqual(readReply("₹5.\nSHOW: investments", "My funds, I don't need returns").cards, []);
    assert.deepEqual(cardsForQuestion("amount invested without returns"), []);
    assert.deepEqual(readReply("Fine.\nSHOW: budgets", "Why is my budget not updating?").cards, ["budgets"]);
  });

  test("the NEXT line becomes questions to tap and never reaches the reader", () => {
    const read = readReply("You spent ₹900.\nNEXT: and last month? | **Biggest category?** | You spent what | " + "x".repeat(60) + "\nSHOW: none", "you spent what");
    assert.equal(read.reply, "You spent ₹900.");
    assert.deepEqual(read.next, ["And last month?", "Biggest category?"]);
  });

  test("the size of a written amount, for drawing it", () => {
    assert.equal(amountOf("₹1,20,500.50"), 120500.5);
    assert.equal(amountOf("₹1.2L"), 120000);
    assert.equal(amountOf("₹3 crore"), 30000000);
    assert.equal(amountOf("12%"), null);
    assert.equal(amountOf("₹500 (20%)"), null);
    assert.equal(amountOf("−₹500"), null);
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
    // Fund names run long; each still belongs in the list.
    assert.equal(shapeReply("Two funds.\nParag Parikh Flexi Cap Fund - Direct Growth: ₹16,41,201.88\nAxis ELSS: ₹1,42,886").rows.length, 2);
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
