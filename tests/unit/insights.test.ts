import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { benchmarkFor, closeOn, compareWithIndex, type IndexClose } from "@/lib/finance/benchmarks";
import { findHabits, habitYear } from "@/lib/finance/habits";
import { extraStep, inferLoanRate, planLoan } from "@/lib/finance/loan-plan";
import { maturityPayout } from "@/lib/finance/maturity";
import { parseTargetMix, toWholePercents } from "@/lib/finance/target-mix";
import { typicalMonthly } from "@/lib/finance/typical-spend";
import { usualSpending, type SpendingRow } from "@/lib/finance/usual-spending";
import { splitDrivers, type DriverInput, type DriverTrade } from "@/lib/finance/wealth-drivers";
import { close, day, pick, rng } from "./helpers";

describe("typical monthly spending", () => {
  const now = day(2026, 6, 30);
  const ago = (days: number, amount: number) => ({ occurredAt: new Date(now.getTime() - days * 86_400_000), amount });

  it("ignores one unusual month", () => {
    const rows = [ago(5, 1000), ago(35, 90_000), ago(65, 1200)];
    assert.equal(typicalMonthly(rows, day(2026, 1, 1), now), 1200);
  });
  it("says nothing without two weeks of history", () => {
    assert.equal(typicalMonthly([ago(2, 500)], day(2026, 6, 20), now), 0);
    assert.equal(typicalMonthly([ago(2, 500)], null, now), 0);
  });
  it("scales a short history up to a month", () => {
    assert.ok(close(typicalMonthly([ago(3, 1000), ago(12, 1000)], day(2026, 6, 10), now), 3000));
  });
});

describe("usual spending behind the cash runway", () => {
  const now = day(2026, 6, 30);
  const row = (id: string, daysAgo: number, amount: number, over: Partial<SpendingRow> = {}): SpendingRow => ({
    id,
    type: "EXPENSE",
    amount,
    accountId: "bank",
    occurredAt: new Date(now.getTime() - daysAgo * 86_400_000),
    recurringRuleId: null,
    trade: null,
    ...over,
  });
  // The same thing three months running, so a typical month equals one of them.
  const monthly = (id: string, amount: number, over: Partial<SpendingRow> = {}) =>
    [5, 35, 65].map((d, i) => row(`${id}${i}`, d, amount, over));
  const run = (rows: SpendingRow[], firstTxn: Date | null = day(2026, 1, 1)) =>
    usualSpending({
      rows,
      dueLinks: new Set(["repaid0", "repaid1", "repaid2"]),
      liquidIds: new Set(["bank"]),
      cards: [{ id: "card", name: "Card", dueDay: 10 }],
      firstTxn,
      today: now,
      horizonDays: 90,
      now,
    });

  it("counts everyday spending once, and nothing that is already scheduled", () => {
    const { everydayMonthly, laterBills } = run([
      ...monthly("food", 1000),
      ...monthly("rent", 9000, { recurringRuleId: "rule" }),
      ...monthly("shares", 5000, { trade: { id: "t" } }),
      ...monthly("repaid", 700),
      ...monthly("pay", 50_000, { type: "INCOME" }),
    ]);
    assert.equal(everydayMonthly, 1000);
    assert.deepEqual(laterBills, []);
  });
  it("adds the card bills after the next one, less refunds", () => {
    const { everydayMonthly, laterBills } = run([
      ...monthly("shop", 3000, { accountId: "card" }),
      ...monthly("refund", 500, { accountId: "card", type: "INCOME" }),
    ]);
    assert.equal(everydayMonthly, 0);
    // The July 10 bill is already known, so only August and September are added.
    assert.deepEqual(laterBills.map((b) => [b.date, b.amount]), [["2026-08-10", -2500], ["2026-09-10", -2500]]);
  });
  it("adds nothing for a new account", () => {
    assert.deepEqual(run([], null), { everydayMonthly: 0, laterBills: [] });
  });
});

describe("holdings against an index", () => {
  const closes: IndexClose[] = [
    ["2026-01-01", 100],
    ["2026-01-05", 110],
    ["2026-06-01", 120],
  ];

  it("only compares currencies that have an index", () => {
    assert.equal(benchmarkFor("INR")?.name, "Nifty 50");
    assert.equal(benchmarkFor("USD")?.name, "S&P 500");
    assert.equal(benchmarkFor("AED"), null);
  });
  it("uses the last close on or before a day", () => {
    assert.equal(closeOn(closes, "2026-01-04"), 100);
    assert.equal(closeOn(closes, "2026-01-05"), 110);
    assert.equal(closeOn(closes, "2025-12-01"), 100);
    assert.equal(closeOn(closes, "2027-01-01"), 120);
    assert.equal(closeOn([], "2026-01-01"), null);
  });
  it("puts the same money in the index on the same days", () => {
    const [row] = compareWithIndex(
      [
        {
          id: "a",
          name: "A",
          assetClass: "ETF",
          invested: 2000,
          value: 2600,
          buys: [
            { day: "2026-01-01", amount: 1000 },
            { day: "2026-06-01", amount: 1000 },
          ],
        },
      ],
      closes,
    );
    assert.equal(row.indexValue, 2200);
    assert.equal(row.points, 20);
    assert.equal(row.since, "2026-01-01");
  });
  it("skips holdings with nothing to compare", () => {
    const base = { id: "a", name: "A", assetClass: "ETF", value: 10 };
    assert.deepEqual(compareWithIndex([{ ...base, invested: 0, buys: [{ day: "2026-01-01", amount: 5 }] }], closes), []);
    assert.deepEqual(compareWithIndex([{ ...base, invested: 10, buys: [] }], closes), []);
  });
});

describe("target mix", () => {
  it("accepts only whole percents of known classes adding up to 100", () => {
    assert.deepEqual(parseTargetMix({ GOLD: 40, ETF: 60, BOND: 0 }), { GOLD: 40, ETF: 60 });
    assert.equal(parseTargetMix({ GOLD: 40, ETF: 50 }), null);
    assert.equal(parseTargetMix({ GOLD: 40.5, ETF: 59.5 }), null);
    assert.equal(parseTargetMix({ TULIPS: 100 }), null);
    assert.equal(parseTargetMix({ GOLD: 120, ETF: -20 }), null);
    assert.equal(parseTargetMix([100]), null);
    assert.equal(parseTargetMix(null), null);
  });
  it("always rounds to exactly 100", () => {
    const r = rng(7);
    for (let i = 0; i < 300; i += 1) {
      const shares = Object.fromEntries(Array.from({ length: 1 + Math.floor(r() * 9) }, (_, k) => [`C${k}`, r() * 1e6 + 1]));
      const whole = Object.values(toWholePercents(shares));
      assert.equal(whole.reduce((s, v) => s + v, 0), 100);
      assert.ok(whole.every((v) => Number.isInteger(v) && v > 0));
    }
    assert.deepEqual(toWholePercents({ A: 0 }), {});
  });
});

describe("why net worth changed", () => {
  const at = (month: number, over: Partial<DriverInput>): DriverInput => ({
    date: String(month),
    dateRaw: `2026-0${month}-28`,
    cutoff: day(2026, month, 28),
    netWorth: 0,
    investments: 0,
    loanBalance: 0,
    ...over,
  });
  const trade = (over: Partial<DriverTrade>): DriverTrade => ({
    action: "BUY",
    amount: 0,
    netAmount: 0,
    occurredAt: day(2026, 2, 10),
    unpaid: false,
    topUp: false,
    ...over,
  });

  it("doesn't count money moved into investments as a gain", () => {
    const { points } = splitDrivers(
      [at(1, { netWorth: 1000 }), at(2, { netWorth: 1050, investments: 550 })],
      [trade({ amount: 500, netAmount: 500 })],
    );
    assert.deepEqual([points[1].market, points[1].saved, points[1].loans], [50, 0, 0]);
  });
  it("keeps holdings that were already owned out of savings", () => {
    const { points, broughtIn } = splitDrivers(
      [at(1, { netWorth: 1000 }), at(2, { netWorth: 1800, investments: 800 })],
      [trade({ amount: 800, netAmount: 800, unpaid: true })],
    );
    assert.equal(broughtIn, 800);
    assert.deepEqual([points[1].market, points[1].saved], [0, 0]);
  });
  it("always adds up to the change in net worth", () => {
    const r = rng(11);
    for (let i = 0; i < 100; i += 1) {
      const inputs = [1, 2, 3, 4].map((m) =>
        at(m, { netWorth: r() * 1e6, investments: r() * 1e5, loanBalance: r() * 1e5 }),
      );
      const trades = Array.from({ length: 6 }, () => {
        const amount = r() * 1e4;
        return trade({
          action: pick(r, ["BUY", "SIP_BUY", "SELL", "DIVIDEND", "INTEREST"] as const),
          amount,
          netAmount: amount * 0.99,
          occurredAt: day(2026, 1 + Math.floor(r() * 4), 15),
          unpaid: r() < 0.3,
        });
      });
      const { points, broughtIn } = splitDrivers(inputs, trades);
      const last = points[3];
      assert.ok(close(last.saved + last.market + last.loans + broughtIn, last.netWorth - points[0].netWorth, 0.05));
    }
  });
  it("copes with no history", () => {
    assert.deepEqual(splitDrivers([], []), { points: [], broughtIn: 0, payouts: 0 });
  });
});

describe("loan plan", () => {
  it("finds the rate a loan was given at", () => {
    // 45 lakh over 20 years at 8.5% is a payment of about 39,052.
    assert.ok(close(inferLoanRate(4_500_000, 240, 39_052)!, 8.5, 0.02));
    assert.equal(inferLoanRate(1000, 10, 100), null);
    assert.equal(inferLoanRate(0, 10, 100), null);
    assert.equal(inferLoanRate(1000, 0, 100), null);
  });
  it("pays off the exact balance", () => {
    const plan = planLoan(300_000, 10_000, 9)!;
    assert.ok(close(plan.payments.reduce((s, p) => s + p.principal, 0), 300_000));
    assert.ok(close(plan.payments.reduce((s, p) => s + p.interest, 0), plan.totalInterest));
  });
  it("never takes longer or costs more when paying extra", () => {
    let before = planLoan(300_000, 5_000, 9)!;
    for (let extra = 500; extra <= 5_000; extra += 500) {
      const plan = planLoan(300_000, 5_000 + extra, 9)!;
      assert.ok(plan.payments.length <= before.payments.length && plan.totalInterest < before.totalInterest);
      before = plan;
    }
  });
  it("handles no interest, and payments that never clear the loan", () => {
    assert.equal(planLoan(1000, 100, 0)!.payments.length, 10);
    assert.equal(planLoan(1_000_000, 1000, 12), null);
    assert.equal(planLoan(0, 100, 5), null);
  });
  it("steps in round amounts for any size of payment", () => {
    assert.equal(extraStep(17_800), 500);
    assert.equal(extraStep(450), 10);
    assert.equal(extraStep(20), 1);
  });
});

describe("what a deposit pays at maturity", () => {
  const fd = {
    type: "FIXED_DEPOSIT",
    assetClass: "FIXED_DEPOSIT",
    invested: 100_000,
    interestRate: 7.3,
    interestFreq: "ON_MATURITY",
    purchaseDate: "2026-01-01T00:00:00.000Z",
    maturityDate: "2027-01-01T00:00:00.000Z",
  };
  it("adds the interest kept until the end", () => {
    assert.deepEqual(maturityPayout(fd), { total: 107_300, interest: 7_300 });
  });
  it("returns only the money put in when interest is paid along the way", () => {
    assert.deepEqual(maturityPayout({ ...fd, interestFreq: "MONTHLY" }), { total: 100_000, interest: 0 });
  });
  it("counts each recurring deposit from its own day", () => {
    const payout = maturityPayout({
      ...fd,
      assetClass: "RECURRING_DEPOSIT",
      invested: 20_000,
      fixedIncomeLots: [
        { amount: 10_000, occurredAt: "2026-01-01T00:00:00.000Z" },
        { amount: 10_000, occurredAt: "2027-01-01T00:00:00.000Z" },
      ],
    });
    assert.deepEqual(payout, { total: 20_730, interest: 730 });
  });
  it("needs a last day", () => {
    assert.equal(maturityPayout({ ...fd, maturityDate: null }), null);
  });
});

describe("spending habits", () => {
  const row = (name: string, values: number[]) => ({ id: name, name, color: null, values });
  it("ranks by growth and sets one-offs aside", () => {
    const { habits, occasional } = findHabits([
      row("Rent", [10, 10, 10, 10, 10, 10]),
      row("Dining", [4, 4, 4, 9, 9, 9]),
      row("Travel", [0, 0, 90, 0, 0, 0]),
      row("Unused", [0, 0, 0, 0, 0, 0]),
    ]);
    assert.deepEqual(habits.map((h) => [h.name, h.delta]), [["Dining", 5], ["Rent", 0]]);
    assert.deepEqual(occasional, ["Travel"]);
  });
  it("doesn't call growth without enough earlier months", () => {
    const { habits } = findHabits([row("Food", [1, 5, 9, 9])]);
    assert.equal(habits[0].before, null);
    assert.equal(habits[0].delta, 0);
  });
  it("adds habits into one year and marks the usual range from the earlier months", () => {
    const { habits } = findHabits([row("Food", [10, 12, 14, 16, 18, 30, 30, 30]), row("Fun", [5, 5, 5, 5, 5, 9, 9, 9])]);
    const year = habitYear(habits);
    assert.deepEqual(year.totals, [15, 17, 19, 21, 23, 39, 39, 39]);
    assert.deepEqual([year.low, year.high, year.oneOffs.length], [17, 21, 0]);
  });
  it("leaves a one-off bill out of the year but lists it", () => {
    const { habits } = findHabits([row("Health", [10, 10, 10, 500, 10, 20, 20, 20])]);
    const year = habitYear(habits);
    assert.deepEqual(year.totals, [10, 10, 10, 10, 10, 20, 20, 20]);
    assert.deepEqual(year.oneOffs, [{ month: 3, name: "Health", amount: 500 }]);
    assert.ok(year.low < 10 && year.high > 10 && year.high < 20);
  });
  it("has nothing to draw without habits", () => {
    assert.deepEqual(habitYear([]), { totals: [], low: 0, high: 0, oneOffs: [] });
  });
});
