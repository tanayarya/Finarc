/** The categorical data palette, in display order. */
export const VIZ = [
  "hsl(var(--viz-1))",
  "hsl(var(--viz-2))",
  "hsl(var(--viz-3))",
  "hsl(var(--viz-4))",
  "hsl(var(--viz-5))",
  "hsl(var(--viz-6))",
  "hsl(var(--viz-7))",
  "hsl(var(--viz-8))",
];

export const vizColor = (index: number) => VIZ[((index % VIZ.length) + VIZ.length) % VIZ.length];
