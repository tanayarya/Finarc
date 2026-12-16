import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";

const calls: Array<number | number[]> = [];
let active = true;
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    matchMedia: () => ({ matches: true }),
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
  },
  document: { visibilityState: "visible" },
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    vibrate: (p: number | number[]) => (calls.push(p), true),
    get userActivation() {
      return { hasBeenActive: active };
    },
  },
});

// Loaded after the browser stubs above are in place.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { haptic, rollTicks, setHapticsEnabled } = require("@/lib/haptics") as typeof import("@/lib/haptics");

describe("haptics", () => {
  beforeEach(() => {
    calls.length = 0;
    active = true;
    store.clear();
  });

  test("plays a pattern per kind, once per event", () => {
    haptic("success");
    haptic("success");
    haptic("tap");
    assert.deepEqual(calls, [[10, 60, 18], 8]);
  });

  test("stays silent before the first tap and when turned off", () => {
    active = false;
    haptic("success");
    active = true;
    setHapticsEnabled(false);
    haptic("success");
    assert.equal(calls.length, 0);
  });

  test("roll ticks slow down like a ratchet, wait for a save buzz, once per burst", async () => {
    await new Promise((r) => setTimeout(r, 120)); // let earlier buzzes end
    haptic("success");
    rollTicks(750);
    rollTicks(750);
    assert.equal(calls.length, 1, "ticks hold off while the success buzz plays");
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(calls.length, 2, "then play once");
    const pattern = calls[1] as number[];
    assert.equal(pattern[0], 0);
    const gaps = pattern.filter((_, i) => i % 2 === 1);
    const pulses = pattern.filter((_, i) => i > 0 && i % 2 === 0);
    assert.ok(pulses.every((p) => p === 5));
    assert.ok(gaps.length >= 5, "several ticks");
    assert.ok(gaps.slice(1).every((g, i) => g > gaps[i] && g >= 25), "each gap longer than the last");
    const total = pattern.reduce((a, b) => a + b, 0);
    assert.ok(total <= 760, `ends with the roll (${total} ms)`);
  });
});
