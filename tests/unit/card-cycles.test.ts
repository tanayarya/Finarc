import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { format } from "date-fns";
import { buildCardReport, cycleForMonth, cycleWindows, statementStatus, utilisation } from "@/lib/finance/card-cycles";
import { day } from "./helpers";

const f = (d: Date) => format(d, "yyyy-MM-dd");

describe("statement windows", () => {
  test("due after the statement day falls in the same month", () => {
    const c = cycleForMonth(day(2026, 12, 1), 10, 25);
    assert.deepEqual([f(c.start), f(c.close), f(c.due)], ["2026-11-11", "2026-12-10", "2026-12-25"]);
  });

  test("due on or before the statement day falls in the next month", () => {
    const c = cycleForMonth(day(2026, 12, 1), 22, 5);
    assert.deepEqual([f(c.start), f(c.close), f(c.due)], ["2026-11-23", "2026-12-22", "2027-01-05"]);
  });

  test("the open cycle is the one closing today or later; the statement day belongs to it", () => {
    const onDay = cycleWindows(10, 25, day(2026, 12, 10), 2);
    assert.equal(f(onDay.open.close), "2026-12-10");
    const after = cycleWindows(10, 25, day(2026, 12, 11), 2);
    assert.equal(f(after.open.start), "2026-12-11");
    assert.equal(f(after.open.close), "2027-01-10");
    assert.deepEqual(
      after.closed.map((c) => f(c.close)),
      ["2026-12-10", "2026-11-10"],
    );
  });

  test("billing days are clamped to 28 so short months work", () => {
    const c = cycleForMonth(day(2027, 2, 1), 31, 31);
    assert.equal(f(c.close), "2027-02-28");
  });
});

describe("statement status", () => {
  const now = day(2026, 12, 11);
  test("nothing owed is clear", () => {
    assert.equal(statementStatus(0, 0, day(2026, 12, 20), now).status, "clear");
  });
  test("paid in full (on time or early) is paid", () => {
    assert.equal(statementStatus(5000, 5000, day(2026, 12, 20), now).status, "paid");
    assert.equal(statementStatus(5000, 6000, day(2026, 11, 20), now).status, "paid");
  });
  test("unpaid before the due date is due, with days left", () => {
    const s = statementStatus(5000, 1000, day(2026, 12, 20), now);
    assert.deepEqual([s.status, s.remaining, s.daysToDue], ["due", 4000, 9]);
  });
  test("past the due date: part paid or unpaid", () => {
    assert.equal(statementStatus(5000, 1000, day(2026, 12, 5), now).status, "partial");
    assert.equal(statementStatus(5000, 0, day(2026, 12, 5), now).status, "missed");
  });
  test("utilisation is balance over limit, and needs a limit", () => {
    assert.equal(utilisation(30000, 100000), 0.3);
    assert.equal(utilisation(-50, 100000), 0);
    assert.equal(utilisation(500, null), null);
  });
});

describe("card report from transactions", () => {
  const card = {
    id: "card",
    type: "CREDIT" as const,
    openingBalance: "0" as never,
    creditLimit: "100000" as never,
    statementDay: 10,
    dueDay: 25,
    createdAt: day(2026, 9, 1),
  };
  const t = (id: string, type: string, amount: string, when: Date, extra: Record<string, string | null> = {}) => ({
    id,
    type: type as never,
    amount: amount as never,
    occurredAt: when,
    accountId: type === "CREDIT_PAYMENT" ? null : "card",
    fromAccountId: type === "CREDIT_PAYMENT" ? "bank" : null,
    toAccountId: type === "CREDIT_PAYMENT" ? "card" : null,
    ...extra,
  });
  const txns = [
    t("a", "EXPENSE", "20000", day(2026, 10, 15)), // Nov 10 statement
    t("b", "EXPENSE", "10000", day(2026, 11, 2)),
    t("c", "INCOME", "1000", day(2026, 11, 5)), // refund
    t("d", "CREDIT_PAYMENT", "29000", day(2026, 11, 20)), // pays the Nov statement in full
    t("e", "EXPENSE", "45000", day(2026, 11, 25)), // Dec 10 statement
    t("f", "CREDIT_PAYMENT", "5000", day(2026, 12, 12)), // part of Dec statement, before its due date
    t("g", "EXPENSE", "3000", day(2026, 12, 13)), // open cycle
  ];
  const report = buildCardReport(card, txns, day(2026, 12, 14));

  test("each statement carries the balance at its date and what was paid since", () => {
    const [dec, nov] = report.statements;
    assert.equal(dec.label, "Dec 2026");
    assert.equal(dec.statementBalance, 45000);
    assert.equal(dec.spend, 45000);
    assert.equal(dec.paidSinceClose, 5000);
    assert.equal(dec.status, "due");
    assert.equal(dec.remaining, 40000);
    assert.equal(nov.statementBalance, 29000);
    assert.equal(nov.status, "paid");
    assert.equal(nov.refunds, 1000);
  });

  test("the open cycle shows spend so far and today's balance", () => {
    assert.equal(report.current?.spend, 3000);
    assert.equal(report.current?.balance, 43000);
    assert.equal(report.current?.utilisation, 0.43);
  });

  test("daily utilisation trend ends at today's balance and flags statement days", () => {
    const last = report.trend[report.trend.length - 1];
    assert.equal(last.balance, 43000);
    assert.ok(report.trend.some((p) => p.statement && p.label === "Dec 10"));
    assert.equal(report.stats?.peak, 0.45);
    assert.ok((report.stats?.daysOver30 ?? 0) > 0);
  });

  test("without statement/due days there are no cycles, but the trend still works", () => {
    const bare = buildCardReport({ ...card, statementDay: null, dueDay: null }, txns, day(2026, 12, 14));
    assert.equal(bare.current, null);
    assert.equal(bare.statements.length, 0);
    assert.ok(bare.trend.length > 0);
  });
});

describe("which statement a card payment settles", () => {
  // Imported here so the rest of this file doesn't need the database client.
  const load = () => import("@/lib/finance/credit-cards");

  test("between the statement and its due date: that statement", async () => {
    const { statementDateForPayment } = await load();
    assert.equal(f(statementDateForPayment(day(2026, 12, 15), 10, 25)), "2026-12-10");
    assert.equal(f(statementDateForPayment(day(2026, 12, 25), 10, 25)), "2026-12-10");
    assert.equal(f(statementDateForPayment(day(2026, 12, 10), 10, 25)), "2026-12-10");
  });

  test("after the due date but before the next statement: still the last statement issued", async () => {
    const { statementDateForPayment } = await load();
    assert.equal(f(statementDateForPayment(day(2026, 12, 28), 10, 25)), "2026-12-10");
    assert.equal(f(statementDateForPayment(day(2027, 1, 9), 10, 25)), "2026-12-10");
    // Due day before the statement day (due next month).
    assert.equal(f(statementDateForPayment(day(2027, 1, 3), 22, 5)), "2026-12-22");
    assert.equal(f(statementDateForPayment(day(2027, 1, 12), 22, 5)), "2026-12-22");
  });

  test("same statement and due day: the due day pays the previous month's statement", async () => {
    const { statementDateForPayment } = await load();
    assert.equal(f(statementDateForPayment(day(2027, 1, 15), 15, 15)), "2026-12-15");
    assert.equal(f(statementDateForPayment(day(2027, 1, 20), 15, 15)), "2027-01-15");
  });
});
