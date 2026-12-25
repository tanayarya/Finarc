import { ASSET_CLASSES } from "@/lib/finance/asset-classes";

/** Asset class → whole percent of the portfolio. The parts add up to 100. */
export type TargetMix = Record<string, number>;

/** A usable mix, or null: known classes, whole percents above 0, adding up to 100. */
export function parseTargetMix(value: unknown): TargetMix | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const mix: TargetMix = {};
  for (const [cls, share] of Object.entries(value)) {
    if (!(cls in ASSET_CLASSES) || typeof share !== "number" || !Number.isInteger(share)) return null;
    if (share < 0 || share > 100) return null;
    if (share > 0) mix[cls] = share;
  }
  return Object.values(mix).reduce((sum, share) => sum + share, 0) === 100 ? mix : null;
}

/** Scales shares to whole percents that add up to exactly 100 (largest remainders get the odd points). */
export function toWholePercents(shares: Record<string, number>): TargetMix {
  const entries = Object.entries(shares).filter(([, v]) => v > 0);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  if (total <= 0) return {};
  const scaled = entries.map(([cls, v]) => ({ cls, exact: (v / total) * 100, whole: Math.floor((v / total) * 100) }));
  let left = 100 - scaled.reduce((sum, s) => sum + s.whole, 0);
  for (const s of [...scaled].sort((a, b) => b.exact - b.whole - (a.exact - a.whole))) {
    if (left <= 0) break;
    s.whole += 1;
    left -= 1;
  }
  return Object.fromEntries(scaled.filter((s) => s.whole > 0).map((s) => [s.cls, s.whole]));
}
