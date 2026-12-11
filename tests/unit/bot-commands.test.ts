import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  parseDue,
  parsePayCard,
  parseTransfer,
  splitCommand,
} from "@/lib/telegram/money-commands";
import {
  findUndo,
  pushUndo,
  readUndoStack,
  removeUndo,
} from "@/lib/telegram/undo";

describe("telegram money commands", () => {
  test("splits a command and its words", () => {
    assert.deepEqual(splitCommand("/Transfer@FinarcBot 500  hdfc to cash"), {
      name: "transfer",
      args: ["500", "hdfc", "to", "cash"],
    });
    assert.deepEqual(splitCommand("/today"), { name: "today", args: [] });
    assert.equal(splitCommand("spent 500"), null);
  });

  test("/transfer reads amount, from and to", () => {
    assert.deepEqual(parseTransfer(["5000", "hdfc", "to", "cash"]), {
      amount: 5000,
      fromQuery: "hdfc",
      toQuery: "cash",
    });
    assert.deepEqual(
      parseTransfer(["2k", "from", "sbi", "savings", "into", "hdfc"]),
      {
        amount: 2000,
        fromQuery: "sbi savings",
        toQuery: "hdfc",
      },
    );
    assert.ok("error" in parseTransfer(["5000", "hdfc"]));
    assert.ok("error" in parseTransfer(["hdfc", "to", "cash"]));
    assert.ok("error" in parseTransfer(["0", "a", "to", "b"]));
  });

  test("/paycard amount and source are optional", () => {
    assert.deepEqual(parsePayCard([]), {
      amount: null,
      cardQuery: null,
      fromQuery: null,
    });
    assert.deepEqual(parsePayCard(["amex"]), {
      amount: null,
      cardQuery: "amex",
      fromQuery: null,
    });
    assert.deepEqual(parsePayCard(["5000", "amex", "gold", "from", "hdfc"]), {
      amount: 5000,
      cardQuery: "amex gold",
      fromQuery: "hdfc",
    });
  });

  test("/lent and /borrowed need an amount and a person", () => {
    assert.deepEqual(
      parseDue("lent", ["500", "to", "Ravi", "for", "dinner", "from", "hdfc"]),
      {
        amount: 500,
        person: "Ravi",
        note: "dinner",
        accountQuery: "hdfc",
      },
    );
    assert.deepEqual(
      parseDue("borrowed", ["2000", "from", "Asha", "K", "in", "cash"]),
      {
        amount: 2000,
        person: "Asha K",
        note: null,
        accountQuery: "cash",
      },
    );
    assert.ok("error" in parseDue("lent", ["to", "Ravi"]));
    assert.ok("error" in parseDue("lent", ["500"]));
  });

  test("/got and /repaid can settle everything", () => {
    assert.deepEqual(parseDue("got", ["from", "Ravi"]), {
      amount: null,
      person: "Ravi",
      note: null,
      accountQuery: null,
    });
    // "from" in /got names the person, never an account.
    assert.deepEqual(parseDue("got", ["300", "from", "Ravi"]), {
      amount: 300,
      person: "Ravi",
      note: null,
      accountQuery: null,
    });
    assert.deepEqual(parseDue("repaid", ["1.5k", "to", "Asha"]), {
      amount: 1500,
      person: "Asha",
      note: null,
      accountQuery: null,
    });
  });
});

describe("telegram undo list with dues", () => {
  test("keeps the due link and finds or drops one entry", () => {
    let s = pushUndo([], "a", 0);
    s = pushUndo(s, "b", 1, { id: "d1", kind: "create", amount: "500.00" });
    const restored = readUndoStack(JSON.stringify(s));
    assert.deepEqual(findUndo(restored, "b", 2)?.due, {
      id: "d1",
      kind: "create",
      amount: "500.00",
    });
    assert.equal(findUndo(restored, "zzz", 2), null);
    assert.deepEqual(
      removeUndo(restored, "a", 2).map((e) => e.id),
      ["b"],
    );
    assert.equal(findUndo(restored, "a", 25 * 60 * 60 * 1000), null);
  });
});
