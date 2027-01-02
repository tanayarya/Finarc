import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { Decimal } from "decimal.js";
import type { AccountType, TransactionType } from "@prisma/client";
import { balanceFrom } from "@/lib/finance/balances"; // loads lib/prisma, which puts the server on India time
import { periodWindow } from "@/lib/finance/budgets";
import { withBillingDay } from "@/lib/finance/credit-cards";
import { financeDayKey, nextOccurrence } from "@/lib/finance/dates";
import { rollingYear } from "@/lib/finance/history-reports";
import { savedPeriodMarkers } from "@/lib/finance/period-markers";
import { savingsInterestMarker, savingsInterestPeriod } from "@/lib/services/savings-interest";
import { rng, pick } from "./helpers";

/* These hold whatever TZ the process was started with: run them with TZ=UTC to stand in for Vercel. */

const ist = (key: string, time = "00:00:00") => new Date(`${key}T${time}+05:30`);

describe("the server keeps India time", () => {
  test("a monthly rule on the 1st stays on the 1st", () => {
    let date = ist("2026-01-01");
    const days: string[] = [];
    for (let i = 0; i < 12; i += 1) days.push(financeDayKey((date = nextOccurrence(date, "MONTHLY"))).slice(8));
    assert.deepEqual(new Set(days), new Set(["01"]));
  });

  const run = (from: string, startedOn: string, times: number, every: "MONTHLY" | "YEARLY" = "MONTHLY") => {
    let date = ist(from);
    return Array.from({ length: times }, () => financeDayKey((date = nextOccurrence(date, every, 1, ist(startedOn)))));
  };
  test("a rule on the 31st uses the last day of shorter months, then returns to the 31st", () => {
    assert.deepEqual(run("2026-01-31", "2026-01-31", 5), [
      "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31", "2026-06-30",
    ]);
    assert.deepEqual(run("2027-02-28", "2024-02-29", 1, "YEARLY"), ["2028-02-29"]);
  });
  test("a rule already running on another day is left on it, so nothing is paid twice", () => {
    assert.deepEqual(run("2026-03-28", "2026-01-31", 2), ["2026-04-28", "2026-05-28"]);
    assert.deepEqual(run("2026-03-29", "2026-01-01", 2), ["2026-04-29", "2026-05-29"]);
  });

  test("a budget month runs from midnight to midnight", () => {
    const { start, end } = periodWindow("MONTHLY", ist("2026-03-01", "02:00:00"));
    assert.equal(start.getTime(), ist("2026-03-01").getTime());
    assert.equal(end.getTime() + 1, ist("2026-04-01").getTime());
  });

  test("card due dates and month-ends fall on the day they name", () => {
    assert.equal(withBillingDay(ist("2026-05-10"), 25).getTime(), ist("2026-05-25").getTime());
    const { cutoffs } = rollingYear(ist("2027-01-02", "01:00:00"));
    assert.equal(financeDayKey(cutoffs[cutoffs.length - 1]), "2027-01-02");
    assert.equal(financeDayKey(cutoffs[cutoffs.length - 2]), "2026-12-31");
  });
});

describe("interest already recorded is recognised", () => {
  const { periodStart, periodEnd } = savingsInterestPeriod("QUARTERLY", ist("2027-01-02"));
  const saved = savedPeriodMarkers("SAVINGS_INTEREST", "acc", periodStart, periodEnd);
  test("the marker names the days in India, as Vercel has always written it", () => {
    assert.equal(savingsInterestMarker("acc", periodStart, periodEnd), "SAVINGS_INTEREST:acc:2026-10-01:2026-12-31");
    assert.equal(saved[0], "SAVINGS_INTEREST:acc:2026-10-01:2026-12-31");
  });
  test("the day-early form an India-time server used to write still counts", () => {
    assert.ok(saved.includes("SAVINGS_INTEREST:acc:2026-09-30:2026-12-30"));
  });
  test("the quarter before is not mistaken for it", () => {
    assert.ok(!saved.includes("SAVINGS_INTEREST:acc:2026-07-01:2026-09-30"));
  });
});

describe("balances from sums", () => {
  test("match the ledger added up row by row, for every account type", () => {
    const r = rng(7);
    const types: AccountType[] = ["SAVINGS", "CASH", "CREDIT", "LOAN", "INVESTMENT"];
    const accounts = types.map((type, i) => ({ id: `a${i}`, type, openingBalance: new Decimal(1000 * i) }));
    const ids = [...accounts.map((a) => a.id), null];
    const kinds: TransactionType[] = ["INCOME", "EXPENSE", "TRANSFER", "CREDIT_PAYMENT", "LOAN_PAYMENT"];
    const rows = Array.from({ length: 3000 }, () => ({
      type: pick(r, kinds),
      amount: new Decimal(Math.round(r() * 1e7)).div(100),
      accountId: pick(r, ids),
      fromAccountId: pick(r, ids),
      toAccountId: pick(r, ids),
    }));
    const groups = new Map<string, (typeof rows)[number]>();
    for (const t of rows) {
      const key = [t.type, t.accountId, t.fromAccountId, t.toAccountId].join("|");
      const group = groups.get(key);
      groups.set(key, { ...t, amount: group ? group.amount.plus(t.amount) : t.amount });
    }
    type Args = Parameters<typeof balanceFrom>;
    for (const a of accounts) {
      const account = a as unknown as Args[0];
      const one = balanceFrom(account, rows as unknown as Args[1]);
      const summed = balanceFrom(account, [...groups.values()] as unknown as Args[1]);
      assert.equal(summed.toFixed(2), one.toFixed(2));
    }
  });
});
