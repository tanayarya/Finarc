import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { priceInAppCurrency, wholeUnits } from "@/lib/services/stock-price";

describe("share prices in the app currency", () => {
  test("a new US share is converted", () => {
    assert.equal(priceInAppCurrency(200, 90), 18000);
  });

  test("a holding bought in rupees gets rupee prices", () => {
    assert.equal(priceInAppCurrency(200, 90, 15000), 18000);
  });

  test("a holding saved in dollars before conversion existed stays in dollars", () => {
    assert.equal(priceInAppCurrency(200, 90, 150), 200);
  });

  test("close currencies are always converted", () => {
    assert.equal(priceInAppCurrency(120, 0.9, 118), 108);
  });

  test("without a rate, a price is used only if it is on the holding's scale", () => {
    assert.equal(priceInAppCurrency(200, null, 150), 200);
    assert.equal(priceInAppCurrency(200, null, 15000), null);
    assert.equal(priceInAppCurrency(200, null), null);
  });

  test("London pence become pounds", () => {
    assert.deepEqual(wholeUnits({ price: 250, currency: "GBp" }), { price: 2.5, currency: "GBP" });
    assert.deepEqual(wholeUnits({ price: 250, currency: "USD" }), { price: 250, currency: "USD" });
  });
});
