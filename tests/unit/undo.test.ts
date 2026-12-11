import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { UNDO_LIMIT, UNDO_WINDOW_MS, isUndoCommand, popUndo, pushUndo, readUndoStack } from "@/lib/telegram/undo";

const H = 60 * 60 * 1000;

describe("telegram /undo", () => {
  test("recognises /undo only on its own", () => {
    assert.ok(isUndoCommand("/undo"));
    assert.ok(isUndoCommand(" /UNDO "));
    assert.ok(isUndoCommand("/undo@FinarcBot"));
    assert.ok(!isUndoCommand("/undo 3"));
    assert.ok(!isUndoCommand("undo"));
  });

  test("bad or missing stored data reads as an empty list", () => {
    assert.deepEqual(readUndoStack(undefined), []);
    assert.deepEqual(readUndoStack("not json"), []);
    assert.deepEqual(readUndoStack('{"id":"a"}'), []);
    assert.deepEqual(readUndoStack('[{"id":"a","at":1},{"id":2}]'), [{ id: "a", at: 1 }]);
  });

  test("undoes newest first and keeps the rest", () => {
    let s = pushUndo([], "a", 0);
    s = pushUndo(s, "b", 1 * H);
    const first = popUndo(s, 2 * H);
    assert.equal(first.entry?.id, "b");
    const second = popUndo(first.rest, 2 * H);
    assert.equal(second.entry?.id, "a");
    assert.equal(popUndo(second.rest, 2 * H).entry, null);
  });

  test("nothing older than a day is undone", () => {
    const s = pushUndo([], "old", 0);
    const r = popUndo(s, UNDO_WINDOW_MS + 1);
    assert.equal(r.entry, null);
    assert.deepEqual(r.rest, []);
  });

  test("keeps only the last few", () => {
    let s: ReturnType<typeof pushUndo> = [];
    for (let i = 0; i < UNDO_LIMIT + 5; i += 1) s = pushUndo(s, `t${i}`, i);
    assert.equal(s.length, UNDO_LIMIT);
    assert.equal(s[0].id, "t5");
  });
});
