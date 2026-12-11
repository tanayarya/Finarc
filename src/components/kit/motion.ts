/** Shared motion presets so every widget moves with the same feel. */
export const ease = [0.22, 1, 0.36, 1] as const;

export const spring = {
  /** Cards and panels settling in. */
  soft: { type: "spring", stiffness: 260, damping: 28 },
  /** Selection pills, toggles, indicators. */
  snappy: { type: "spring", stiffness: 500, damping: 38 },
  /** Bars, rings and meters filling. */
  fill: { type: "spring", stiffness: 140, damping: 20, mass: 0.9 },
} as const;

/** Entrance delay for the n-th widget on a page. */
export const stagger = (index = 0, base = 0.06) => Math.min(index, 14) * base;
