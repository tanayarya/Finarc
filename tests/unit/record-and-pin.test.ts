import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Release } from "@/lib/ai-release";
import { confirmation } from "@/lib/services/assistant";
import { buildRecordTools, namesADay, wroteAmount } from "@/lib/services/ai-record";
import { hashPin, isHashed, matchesPin } from "@/lib/services/pin-hash";
import type { Refs } from "@/lib/services/record-refs";
import { addToMemory, MEMORY_MS, readMemory } from "@/lib/telegram/memory";

describe("the stored PIN", () => {
  test("is not readable, differs each time, and opens only to the right digits", async () => {
    const [a, b] = await Promise.all([hashPin("482913"), hashPin("482913")]);
    assert.ok(isHashed(a) && !a.includes("482913"));
    assert.notEqual(a, b);
    assert.equal(await matchesPin("482913", a), true);
    assert.equal(await matchesPin("482914", a), false);
  });
  test("one saved by an older version still works until it is replaced", async () => {
    assert.equal(isHashed("482913"), false);
    assert.equal(await matchesPin("482913", "482913"), true);
    assert.equal(await matchesPin("000000", "482913"), false);
  });
  test("a damaged one opens to nothing", async () => {
    for (const broken of ["scrypt$", "scrypt$1$2$3$$", "scrypt$99999999999$8$1$aa$bb", "scrypt$x$8$1$aa$bb"])
      assert.equal(await matchesPin("482913", broken), false);
  });
});

describe("recording what was said", () => {
  test("only an amount the person wrote", () => {
    assert.ok(wroteAmount(["250 coffee, HDFC card"], 250));
    assert.ok(wroteAmount(["spent ₹1,250.50 at Zara"], 1250.5));
    assert.ok(wroteAmount(["2.5k shopping"], 2500));
    assert.ok(wroteAmount(["coffee 250", "HDFC"], 250));
    assert.equal(wroteAmount(["coffee on HDFC"], 250), false);
    assert.equal(wroteAmount(["split 1200 three ways"], 400), false);
  });
  test("a day only when one was named", () => {
    for (const text of ["250 coffee yesterday", "rent on 3rd", "fuel 12/11", "uber last friday", "kal 300 chai", "paid on 4 March"]) assert.ok(namesADay(text), text);
    for (const text of ["250 coffee HDFC card", "market 400", "monitor 12000", "decathlon 900"]) assert.equal(namesADay(text), false, text);
  });

  const refs = {
    accounts: new Map(
      [
        ["sal", "HDFC Salary Account", "SAVINGS"],
        ["card", "HDFC Regalia Gold", "CREDIT"],
        ["loan", "HDFC Car Loan", "LOAN"],
      ].map(([id, name, type]) => [id, { id, name, type, archived: false }]),
    ),
    categories: new Map([["food", { id: "food", name: "Dining Out", kind: "EXPENSE", archived: false }]]),
  } as unknown as Refs;
  const tools = (said: string[], earlier: string[] = [], defaultAccountId = "") =>
    buildRecordTools({ said, earlier, refs, currency: "INR", defaultAccountId, onRecorded: () => assert.fail("saved"), onChanged: () => assert.fail("changed") });
  const record = (said: string[], args: Record<string, unknown>) => tools(said)[0].run({ type: "EXPENSE", ...args });

  test("is refused, and never saved, when something is unclear or made up", async () => {
    await assert.rejects(record(["coffee"], { amount: 250 }), /didn't write 250/);
    await assert.rejects(record(["coffee"], {}), /amount is missing/);
    await assert.rejects(record(["250 coffee"], { amount: 250 }), /which account paid/);
    await assert.rejects(record(["250 coffee hdfc"], { amount: 250, account: "HDFC" }), /could be HDFC Salary Account or HDFC Regalia Gold/);
    await assert.rejects(record(["250 coffee from the loan"], { amount: 250, account: "HDFC Car Loan" }), /No account called/);
    await assert.rejects(record(["250 coffee on 2 Jan 2099"], { amount: 250, account: "HDFC Regalia Gold", day: "2099-01-02" }), /hasn't come yet/);
  });
  test("changing is offered only for entries of this talk", async () => {
    assert.deepEqual(tools(["hi"]).map((t) => t.name), ["record_transaction"]);
    const change = tools(["remove that"], ["mine"])[1];
    assert.equal(change.name, "change_entry");
    await assert.rejects(change.run({ entry: "someone-elses", remove: true }), /recorded in this talk/);
  });
  test("is confirmed in the app's own words", () => {
    const coffee = { type: "expense", amount: "₹250.00", description: "Coffee", account: "HDFC Regalia Gold" };
    assert.equal(confirmation([coffee], "INR"), "Added ₹250.00 for Coffee, from HDFC Regalia Gold.");
    assert.equal(confirmation([coffee, { ...coffee, amount: "₹1,000.50" }], "INR"), "Added 2 expenses, ₹1,250.50 in all.");
    assert.equal(confirmation([{ type: "transfer", amount: "₹500.00", description: null, from: "A", to: "B" }], "INR"), "Moved ₹500.00 from A to B.");
  });
});

describe("an answer shown as it is written", () => {
  const run = (pieces: string[], sources = ["₹500.00", "₹300.00"]) => {
    const seen: string[] = [];
    const release = new Release(() => sources, (text) => seen.push(text));
    pieces.forEach((p) => release.push(p));
    return { seen, release };
  };
  test("a sentence at a time, never half of one", () => {
    assert.deepEqual(run(["You spent ₹5", "00 on food.", " That is", " less than before.\nFood: ₹300", ".00\n"]).seen.map((t) => t.trim()), [
      "You spent ₹500 on food.",
      "You spent ₹500 on food. That is less than before.",
      "You spent ₹500 on food. That is less than before.\nFood: ₹300.00",
    ]);
  });
  test("a dot in an amount doesn't end a sentence", () => {
    assert.deepEqual(run(["It was Rs. 500 in all, or about 1.5 times more. Then"]).seen.map((t) => t.trim()), ["It was Rs. 500 in all, or about 1.5 times more."]);
  });
  test("a figure that isn't in the data is never shown, nor anything after it", () => {
    assert.deepEqual(run(["Food was ₹500.\n", "Rent was ₹9,999.\n", "Fuel was ₹300.\n"]).seen.map((t) => t.trim()), ["Food was ₹500."]);
  });
  test("lines meant for the app stay out", () => {
    assert.deepEqual(run(["Food was ₹500.\nNEXT: And rent? | And fuel?\nSHOW: spending\n"]).seen.map((t) => t.trim()), ["Food was ₹500."]);
  });
  test("a remark before a lookup is taken back", () => {
    const { seen, release } = run(["Let me look.\n"]);
    release.restart();
    assert.deepEqual(seen, ["Let me look.\n", ""]);
  });
});

describe("what the bot remembers", () => {
  const turn = (question: string, at: number) => ({ question, reply: "ok", at });
  test("the last few turns, and nothing once the talk has gone cold", () => {
    let turns = [turn("q0", 0)];
    for (let i = 1; i < 12; i += 1) turns = addToMemory(turns, turn(`q${i}`, i));
    assert.equal(turns.length, 8);
    assert.equal(turns[7].question, "q11");
    const raw = JSON.stringify(turns);
    assert.equal(readMemory(raw, 1000).length, 8);
    assert.equal(readMemory(raw, MEMORY_MS + 100).length, 0);
    assert.deepEqual(readMemory("nonsense", 0), []);
  });
});
