import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { financeMonthRange, previousRange, rangeForKind } from "@/lib/finance/dates";
import { parseMonth, summarise, type BillEvent } from "@/lib/finance/bills-calendar";

describe("date ranges", () => {
  test("a custom range compares against the same number of days just before it", () => {
    const range = rangeForKind("CUSTOM", {
      from: new Date("2026-11-01T06:00:00Z"),
      to: new Date("2026-11-15T06:00:00Z"),
    });
    const prev = previousRange(range);
    const days = (r: { from: Date; to: Date }) => Math.round((r.to.getTime() - r.from.getTime()) / 86_400_000);
    assert.equal(days(range), 15);
    assert.equal(days(prev), 15);
    assert.equal(prev.to.getTime() + 1, range.from.getTime());
  });

  test("month range covers the whole month in India time", () => {
    const { from, to } = financeMonthRange(2026, 1); // February
    assert.equal(from.toISOString(), "2026-01-31T18:30:00.000Z");
    assert.equal(to.toISOString(), "2026-02-28T18:29:59.999Z");
  });
});

describe("bills calendar helpers", () => {
  test("month parameter is validated", () => {
    assert.deepEqual(parseMonth("2027-01"), { year: 2027, month: 0 });
    const fallback = parseMonth("garbage", new Date("2026-12-11T10:00:00Z"));
    assert.deepEqual(fallback, { year: 2026, month: 11 });
    assert.deepEqual(parseMonth("2026-13", new Date("2026-12-11T10:00:00Z")), { year: 2026, month: 11 });
  });

  test("totals: going out, still to pay, coming in", () => {
    const e = (over: Partial<BillEvent>): BillEvent => ({
      id: Math.random().toString(36),
      date: "2026-12-01",
      kind: "recurring",
      direction: "out",
      title: "x",
      subtitle: null,
      amount: 100,
      status: "scheduled",
      href: null,
      ...over,
    });
    const totals = summarise([
      e({ amount: 200, status: "done" }),
      e({ amount: 300, status: "scheduled" }),
      e({ kind: "card", amount: 5000, status: "due" }),
      e({ kind: "card", amount: 1000, status: "overdue" }),
      e({ direction: "in", amount: 88170, status: "scheduled" }),
      e({ direction: "move", amount: 10000 }),
      e({ kind: "statement", direction: "none", amount: 4000, status: "info" }),
    ]);
    assert.deepEqual(totals, { out: 6500, in: 88170, outstanding: 6300, count: 6 });
  });
});
