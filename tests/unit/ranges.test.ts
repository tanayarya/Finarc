import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Decimal } from "decimal.js";
import {
  financeDayCount,
  financeDayKey,
  financeDayOf,
  financeRangeLabel,
  previousRange,
  rangeForKind,
  rangeFromParams,
} from "@/lib/finance/dates";
import { categoryShares, flowsIn, flowSeries, summariseFlows, type LoadedFlow } from "@/lib/finance/analytics";
import { customPoints } from "@/lib/finance/history-reports";
import { statementPaymentAmount } from "@/lib/finance/credit-cards";
import { day } from "./helpers";

const ist = (key: string, time = "12:00:00") => new Date(`${key}T${time}+05:30`);
const span = (from: string, to: string) => ({ from: ist(from), to: ist(to) });

describe("picking a range", () => {
  test("covers all of its last day, so that day's transactions count", () => {
    const range = rangeForKind("CUSTOM", span("2025-01-05", "2025-01-20"));
    assert.equal(range.from.getTime(), ist("2025-01-05", "00:00:00").getTime());
    assert.ok(ist("2025-01-20", "23:59:59") <= range.to);
    assert.ok(ist("2025-01-21", "00:00:00") > range.to);
  });

  test("days given in the wrong order are put right", () => {
    const range = rangeForKind("CUSTOM", span("2025-06-30", "2024-04-01"));
    assert.equal(financeDayKey(range.from), "2024-04-01");
    assert.equal(financeDayKey(range.to), "2025-06-30");
  });

  test("a day tapped on the calendar stays that day in India", () => {
    assert.equal(financeDayKey(financeDayOf(new Date(2025, 0, 5))), "2025-01-05");
    assert.equal(financeDayKey(financeDayOf(new Date(2024, 1, 29))), "2024-02-29");
  });

  test("a whole past year compares with the year before it", () => {
    const range = rangeForKind("CUSTOM", span("2025-01-01", "2025-12-31"));
    assert.equal(financeDayCount(range.from, range.to), 365);
    const before = previousRange(range);
    assert.equal(financeDayKey(before.from), "2024-01-02"); // 365 days back; 2024 had 366
    assert.equal(before.to.getTime() + 1, range.from.getTime());
  });
});

describe("range labels always say the year", () => {
  const label = (from: string, to: string, short = false) =>
    financeRangeLabel(ist(from, "00:00:00"), ist(to, "23:59:59"), { short });
  test("whole years and months read as such", () => {
    assert.equal(label("2025-01-01", "2025-12-31"), "2025");
    assert.equal(label("2024-01-01", "2025-12-31"), "2024 – 2025");
    assert.equal(label("2024-02-01", "2024-02-29"), "Feb 2024");
    assert.equal(label("2025-02-01", "2025-04-30"), "Feb – Apr 2025");
  });
  test("other ranges name their days", () => {
    assert.equal(label("2025-01-05", "2025-01-20"), "Jan 5 – Jan 20, 2025");
    assert.equal(label("2025-12-25", "2026-01-04"), "Dec 25, 2025 – Jan 4, 2026");
    assert.equal(label("2025-11-05", "2025-11-05"), "Nov 5, 2025");
  });
  test("short labels leave the days out", () => {
    assert.equal(label("2025-01-05", "2025-01-20", true), "Jan 2025");
    assert.equal(label("2025-12-25", "2026-01-04", true), "Dec 2025 – Jan 2026");
  });
});

describe("ranges in requests", () => {
  const read = (query: string) => rangeFromParams(new URLSearchParams(query));
  test("reads a custom range", () => {
    const range = read(`kind=CUSTOM&from=${ist("2024-03-01").toISOString()}&to=${ist("2025-03-31").toISOString()}`);
    assert.equal(range.label, "Mar 2024 – Mar 2025");
  });
  test("an unknown or missing kind is this month", () => {
    assert.equal(read("").kind, "MONTH");
    assert.equal(read("kind=DECADE").kind, "MONTH");
  });
  test("a broken date is refused, not guessed", () => {
    assert.throws(() => read("kind=CUSTOM&from=garbage"), /isn't valid/);
  });
});

describe("history points for a chosen range", () => {
  const range = (from: string, to: string) => rangeForKind("CUSTOM", span(from, to));
  const now = ist("2027-01-02");
  test("short ranges go by day, long ones by month", () => {
    assert.equal(customPoints(range("2025-01-05", "2025-01-20"), now).length, 16);
    const year = customPoints(range("2025-01-01", "2025-12-31"), now);
    assert.equal(year.length, 12);
    assert.equal(year[0].label, "Jan 2025");
    assert.equal(financeDayKey(year[1].cutoff), "2025-02-28");
  });
  test("the last month ends where the range does", () => {
    const points = customPoints(range("2025-01-10", "2025-08-15"), now);
    assert.equal(financeDayKey(points[points.length - 1].cutoff), "2025-08-15");
  });
  test("nothing is drawn after today", () => {
    const points = customPoints(range("2026-12-20", "2027-03-31"), now);
    assert.equal(financeDayKey(points[points.length - 1].at), "2027-01-02");
  });
});

/* ── One read of a range, summed several ways ────────────────────────────── */

const flow = (over: Partial<Record<keyof LoadedFlow, unknown>>): LoadedFlow =>
  ({
    id: Math.random().toString(36),
    type: "EXPENSE",
    amount: new Decimal(100),
    occurredAt: ist("2025-03-10"),
    accountId: "bank",
    categoryId: "food",
    account: { type: "SAVINGS" },
    category: { name: "Food", color: null },
    trade: null,
    ...over,
  }) as LoadedFlow;

describe("report sums", () => {
  const rows = [
    flow({ type: "INCOME", amount: new Decimal(5000), categoryId: null, category: null }),
    flow({ amount: new Decimal(300) }),
    flow({ amount: new Decimal(700), categoryId: "rent", category: { name: "Rent", color: null }, occurredAt: ist("2025-03-31", "23:30:00") }),
    flow({ amount: new Decimal(50), categoryId: null, category: null }), // no category: spent, but not in the breakdown
    flow({ amount: new Decimal(9999), trade: { id: "t" } }), // investment buy
    flow({ id: "lent", amount: new Decimal(8888) }), // money lent
    flow({ type: "INCOME", amount: new Decimal(40), account: { type: "CREDIT" } }), // card refund
    flow({ amount: new Decimal(11), occurredAt: ist("2025-04-01", "00:10:00") }), // next month
  ];
  const dues = new Map([["lent", "due"]]);
  const march = rangeForKind("CUSTOM", span("2025-03-01", "2025-03-31"));
  const inMarch = flowsIn(rows, march);

  test("totals, series and categories agree", () => {
    const totals = summariseFlows(inMarch, dues);
    assert.equal(totals.income.toNumber(), 5000);
    assert.equal(totals.expense.toNumber(), 1050);
    const series = flowSeries(march, inMarch, dues);
    assert.equal(series.length, 31);
    assert.equal(series.reduce((sum, p) => sum + p.expense, 0), 1050);
    assert.equal(series[30].expense, 700);
    assert.deepEqual(
      categoryShares(inMarch, dues).map((c) => [c.name, c.amount, c.share]),
      [["Rent", 700, 0.7], ["Food", 300, 0.3]],
    );
  });

  test("long ranges go by month and keep empty ones", () => {
    const year = rangeForKind("CUSTOM", span("2025-01-01", "2025-12-31"));
    const series = flowSeries(year, rows, dues);
    assert.deepEqual(series.slice(0, 4).map((p) => [p.date, p.expense]), [
      ["Jan 2025", 0],
      ["Feb 2025", 0],
      ["Mar 2025", 1050],
      ["Apr 2025", 11],
    ]);
  });
});

describe("what a card payment settles", () => {
  const card = { id: "card", type: "CREDIT" as const, openingBalance: new Decimal(0), statementDay: 10, dueDay: 25 };
  const txn = (type: string, amount: number, at: Date) =>
    ({
      type,
      amount: new Decimal(amount),
      occurredAt: at,
      accountId: type === "CREDIT_PAYMENT" ? null : "card",
      fromAccountId: type === "CREDIT_PAYMENT" ? "bank" : null,
      toAccountId: type === "CREDIT_PAYMENT" ? "card" : null,
    }) as Parameters<typeof statementPaymentAmount>[1][number];
  const due = day(2026, 5, 25);
  const pay = (...txns: ReturnType<typeof txn>[]) =>
    statementPaymentAmount(card as unknown as Parameters<typeof statementPaymentAmount>[0], txns, due).toNumber();

  test("the last statement, not what was spent after it", () => {
    assert.equal(pay(txn("EXPENSE", 1000, day(2026, 5, 2)), txn("EXPENSE", 400, day(2026, 5, 15))), 1000);
  });
  test("less payments and refunds since the statement", () => {
    assert.equal(
      pay(txn("EXPENSE", 1000, day(2026, 5, 2)), txn("CREDIT_PAYMENT", 300, day(2026, 5, 12)), txn("INCOME", 50, day(2026, 5, 13))),
      650,
    );
  });
  test("nothing when it is already paid", () => {
    assert.equal(pay(txn("EXPENSE", 1000, day(2026, 5, 2)), txn("CREDIT_PAYMENT", 1000, day(2026, 5, 12)), txn("EXPENSE", 90, day(2026, 5, 20))), 0);
  });
});
