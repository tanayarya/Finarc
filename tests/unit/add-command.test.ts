import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isAddCommand, matchByName, parseAddCommand, splitCategory } from "@/lib/telegram/add-command";

const ok = (text: string) => {
  const parsed = parseAddCommand(text);
  assert.ok(!("error" in parsed), `expected "${text}" to parse`);
  return parsed as Exclude<typeof parsed, { error: string }>;
};

describe("/add parsing", () => {
  test("recognises the command (also with the bot's name)", () => {
    assert.ok(isAddCommand("/add 450 food"));
    assert.ok(isAddCommand("/add@FinarcBot 450 food"));
    assert.ok(!isAddCommand("/address"));
    assert.ok(!isAddCommand("Spent 450 on food"));
  });

  test("/add 450 food", () => {
    assert.deepEqual(ok("/add 450 food"), {
      type: "EXPENSE",
      amount: 450,
      words: ["food"],
      accountQuery: null,
      daysAgo: 0,
    });
  });

  test("amount formats: commas, decimals, ₹, k and L", () => {
    assert.equal(ok("/add 1,200 fuel").amount, 1200);
    assert.equal(ok("/add 99.5 tea").amount, 99.5);
    assert.equal(ok("/add ₹300 snacks").amount, 300);
    assert.equal(ok("/add 2.5k shopping").amount, 2500);
    assert.equal(ok("/add 1L insurance").amount, 100000);
  });

  test("account after from / via / using", () => {
    const p = ok("/add 1200 fuel from hdfc classic");
    assert.deepEqual([p.words, p.accountQuery], [["fuel"], "hdfc classic"]);
    assert.equal(ok("/add 50 tea via cash").accountQuery, "cash");
  });

  test("account straight after the amount (no category words)", () => {
    const p = ok("/add 300 from smoke card");
    assert.deepEqual([p.words, p.accountQuery], [[], "smoke card"]);
    assert.equal(ok("/add income 500 into hdfc").accountQuery, "hdfc");
  });

  test("a trailing keyword with no name after it stays in the description", () => {
    const p = ok("/add 60 coffee to go from");
    assert.deepEqual([p.words, p.accountQuery], [["coffee", "to", "go", "from"], null]);
  });

  test("description words stay with the category words", () => {
    assert.deepEqual(ok("/add 450 food lunch with team").words, ["food", "lunch", "with", "team"]);
    assert.deepEqual(ok("/add 300 on food").words, ["food"]);
  });

  test("yesterday / today", () => {
    assert.equal(ok("/add 120 milk yesterday").daysAgo, 1);
    assert.deepEqual(ok("/add 120 milk today").words, ["milk"]);
  });

  test("income: keyword or plus sign; account after in/into", () => {
    const a = ok("/add income 5000 freelance into hdfc");
    assert.deepEqual([a.type, a.amount, a.words, a.accountQuery], ["INCOME", 5000, ["freelance"], "hdfc"]);
    assert.equal(ok("/add +5000 freelance").type, "INCOME");
  });

  test("helpful errors", () => {
    assert.ok("error" in parseAddCommand("/add"));
    assert.ok("error" in parseAddCommand("/add food 450"));
    assert.ok("error" in parseAddCommand("/add 0 food"));
  });
});

describe("matching names", () => {
  const cats = [
    { name: "Food" },
    { name: "Fuel" },
    { name: "Fruits" },
    { name: "Heath Supliments" },
    { name: "Miscellaneous" },
  ];
  test("exact beats prefix; prefix beats contains", () => {
    assert.equal(matchByName(cats, "food").match?.name, "Food");
    assert.equal(matchByName(cats, "misc").match?.name, "Miscellaneous");
    assert.equal(matchByName(cats, "supli").match?.name, "Heath Supliments");
  });
  test("ambiguous prefixes are reported, not guessed", () => {
    const r = matchByName(cats, "f");
    assert.equal(r.match, null);
    assert.ok(r.ambiguous.length >= 3);
  });
  test("category is the longest leading match; the rest is the description", () => {
    assert.deepEqual(splitCategory(cats, ["food", "lunch", "with", "team"]), {
      category: { name: "Food" },
      description: "lunch with team",
    });
    assert.deepEqual(splitCategory(cats, ["heath", "supliments", "whey"]), {
      category: { name: "Heath Supliments" },
      description: "whey",
    });
    assert.deepEqual(splitCategory(cats, ["zzz", "thing"]), { category: null, description: "zzz thing" });
  });
  test("accounts match by any word of the name", () => {
    const accounts = [{ name: "HDFC Classic" }, { name: "HDFC Millenia" }, { name: "Kotak Infinity" }];
    assert.equal(matchByName(accounts, "kotak").match?.name, "Kotak Infinity");
    assert.equal(matchByName(accounts, "millenia").match?.name, "HDFC Millenia");
    assert.equal(matchByName(accounts, "hdfc").match, null);
  });
});
