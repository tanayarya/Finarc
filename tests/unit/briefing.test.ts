import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { briefingFor, spendingClimb } from "@/lib/briefing";

const now = new Date(2026, 11, 28, 12);
const inDays = (n: number) => new Date(2026, 11, 28 + n, 9).toISOString();
type Facts = Parameters<typeof briefingFor>[0];
const facts = (patch: Partial<Record<keyof Facts, unknown>> = {}) =>
  ({
    summary: { income: "0", expense: "0", net: "0" },
    budgets: [],
    upcomingRecurring: [],
    creditObligations: [],
    accountDistribution: [{}],
    ...patch,
  }) as unknown as Facts;
const said = (f: Facts) =>
  briefingFor(f, now)
    .parts.map((p) => (typeof p === "string" ? p : `[${p.amount}]`))
    .join("");
const budget = (name: string, status: string, remaining: string, usage: number) => ({ name, status, remaining, usage });

describe("the assistant's opening line", () => {
  test("money about to leave comes before everything else, soonest first", () => {
    const f = facts({
      upcomingRecurring: [
        { name: "Salary", type: "INCOME", amount: "9000", date: inDays(0) },
        { name: "Rent", type: "EXPENSE", amount: "500", date: inDays(1) },
      ],
      budgets: [budget("Food", "OVER_BUDGET", "-20", 1.2)],
    });
    assert.equal(said(f), "Rent is due tomorrow: [500].");
    assert.equal(briefingFor(f, now).question, "What's due next?");
    const card = { name: "Visa", daysUntilDue: 0, balance: "75" };
    assert.equal(said({ ...f, creditObligations: [card] } as unknown as Facts), "Visa is due today: [75].");
  });

  test("bills further off, and cards with nothing owed, don't take over", () => {
    const f = facts({
      upcomingRecurring: [{ name: "Rent", type: "EXPENSE", amount: "500", date: inDays(5) }],
      creditObligations: [{ name: "Visa", daysUntilDue: 0, balance: "0" }],
      summary: { income: "100", expense: "40", net: "60" },
    });
    assert.equal(said(f), "You've kept [60] so far this month.");
  });

  test("the budget furthest over, then the one closest to its limit", () => {
    const near = [budget("Fuel", "NEAR_LIMIT", "30", 0.86), budget("Food", "NEAR_LIMIT", "10", 0.95)];
    assert.equal(said(facts({ budgets: near })), "Food is nearly used up: [10] left.");
    const over = [budget("Fun", "OVER_BUDGET", "-5", 1.1), budget("Trips", "OVER_BUDGET", "-90", 1.05)];
    assert.equal(said(facts({ budgets: [...near, ...over] })), "Trips is [90] over budget.");
  });

  test("a short month, an empty month and an empty app", () => {
    assert.equal(said(facts({ summary: { income: "10", expense: "25", net: "-15" } })), "You're [15] short so far this month.");
    assert.equal(said(facts()), "Nothing recorded in December yet.");
    assert.equal(said(facts({ accountDistribution: [] })), "Add an account and I'll keep an eye on it.");
  });
});

describe("the spending hill", () => {
  test("adds up day by day, stops at today and finds the heaviest day", () => {
    const climb = spendingClimb([{ expense: 0 }, { expense: 40 }, { expense: 10 }, { expense: 999 }], new Date(2026, 11, 3));
    assert.deepEqual(climb.days.map((d) => d.total), [0, 40, 50]);
    assert.equal(climb.total, 50);
    assert.equal(climb.biggest, 1);
  });

  test("nothing spent has no biggest day", () => {
    assert.equal(spendingClimb([{ expense: 0 }], now).biggest, -1);
  });
});
