/** Small deterministic helpers shared by the unit tests (no database involved). */

/** Seeded pseudo-random numbers so a failing case can be reproduced. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(r: () => number, items: readonly T[]): T {
  return items[Math.floor(r() * items.length)];
}

/** Local date at noon (avoids edge-of-day surprises in date maths). */
export function day(y: number, m: number, d: number, h = 12) {
  return new Date(y, m - 1, d, h, 0, 0, 0);
}

export const close = (a: number, b: number, eps = 0.005) => Math.abs(a - b) <= eps;
