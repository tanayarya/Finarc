import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { anchorSnapshot, heldShareAt } from "@/lib/finance/history";
import { day } from "./helpers";

describe("investments held at a past date", () => {
  const fund = {
    type: "MUTUAL_FUND",
    units: "150",
    trades: [
      { action: "BUY" as const, units: "100", amount: "10000", occurredAt: day(2026, 3, 1) },
      { action: "SIP_BUY" as const, units: "50", amount: "5000", occurredAt: day(2026, 6, 1) },
    ],
  };

  test("before the first buy nothing was held", () => {
    const share = heldShareAt(fund, day(2026, 2, 1));
    assert.ok("ratio" in share && share.ratio.toNumber() === 0);
  });

  test("between buys only the earlier units count", () => {
    const share = heldShareAt(fund, day(2026, 4, 1));
    assert.ok("ratio" in share);
    assert.equal(share.ratio.toFixed(4), (100 / 150).toFixed(4));
  });

  test("after all trades it is the whole position", () => {
    const share = heldShareAt(fund, day(2026, 12, 1));
    assert.ok("ratio" in share && share.ratio.toNumber() === 1);
  });

  test("units sold since are added back for earlier dates", () => {
    const sold = {
      ...fund,
      units: "0",
      trades: [...fund.trades, { action: "SELL" as const, units: "150", amount: "18000", occurredAt: day(2026, 9, 1) }],
    };
    const share = heldShareAt(sold, day(2026, 7, 1));
    assert.ok("units" in share && share.units.toNumber() === 150);
  });

  test("holdings imported without trades keep their full weight", () => {
    const share = heldShareAt({ type: "STOCK", units: "40", trades: [] }, day(2020, 1, 1));
    assert.ok("ratio" in share && share.ratio.toNumber() === 1);
  });

  test("provident fund is measured by contributions, not units", () => {
    const pf = {
      type: "PROVIDENT_FUND",
      units: "1",
      trades: [
        { action: "BUY" as const, units: "1", amount: "100000", occurredAt: day(2026, 5, 31) },
        { action: "SIP_BUY" as const, units: "1", amount: "3600", occurredAt: day(2026, 6, 30) },
        { action: "SIP_BUY" as const, units: "1", amount: "3600", occurredAt: day(2026, 7, 31) },
      ],
    };
    const share = heldShareAt(pf, day(2026, 7, 1));
    assert.ok("ratio" in share);
    assert.equal(share.ratio.toFixed(6), (103600 / 107200).toFixed(6));
  });
});

describe("picking the recorded portfolio value for a past point", () => {
  const snaps = ["2026-09-30", "2026-10-03", "2026-11-28"].map((d) => ({
    snapshotDate: new Date(`${d}T00:00:00.000Z`),
  }));
  test("latest snapshot on or before the day, within the window", () => {
    assert.equal(
      anchorSnapshot(snaps, "2026-10-31", "2026-10-01")?.snapshotDate.toISOString().slice(0, 10),
      "2026-10-03",
    );
    assert.equal(
      anchorSnapshot(snaps, "2026-12-03", "2026-11-26")?.snapshotDate.toISOString().slice(0, 10),
      "2026-11-28",
    );
  });
  test("none when every snapshot is outside the window", () => {
    assert.equal(anchorSnapshot(snaps, "2026-08-31", "2026-08-01"), null);
    assert.equal(anchorSnapshot(snaps, "2026-12-09", "2026-12-02"), null);
  });
});
