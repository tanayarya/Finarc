export interface Point {
  x: number;
  y: number;
}

/**
 * Monotone cubic interpolation (Fritsch–Carlson): a smooth line through the
 * points that never overshoots them, so a flat run stays flat.
 */
export function monotonePath(points: Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M${points[0].x},${points[0].y}`;
  if (n === 2) return `M${points[0].x},${points[0].y}L${points[1].x},${points[1].y}`;

  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = dx[i] === 0 ? 0 : (points[i + 1].y - points[i].y) / dx[i];
  }

  const tangent: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangent[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangent[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }
  tangent[n - 1] = slope[n - 2];

  let d = `M${round(points[0].x)},${round(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const c1x = points[i].x + h;
    const c1y = points[i].y + tangent[i] * h;
    const c2x = points[i + 1].x - h;
    const c2y = points[i + 1].y - tangent[i + 1] * h;
    d += `C${round(c1x)},${round(c1y)} ${round(c2x)},${round(c2y)} ${round(points[i + 1].x)},${round(points[i + 1].y)}`;
  }
  return d;
}

/** Point on a circle; 0° points right, angles grow clockwise (SVG space). */
export function polar(cx: number, cy: number, r: number, degrees: number): Point {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** An open arc path from `start` to `end` degrees, drawn clockwise. */
export function arcPath(cx: number, cy: number, r: number, start: number, end: number): string {
  const a = polar(cx, cy, r, start);
  const b = polar(cx, cy, r, end);
  const large = end - start > 180 ? 1 : 0;
  return `M${round(a.x)},${round(a.y)}A${r},${r} 0 ${large} 1 ${round(b.x)},${round(b.y)}`;
}

export function round(value: number) {
  return Math.round(value * 100) / 100;
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** Rounded-top rect path (rounded at the bar's free end). */
export function barPath(x: number, y: number, width: number, height: number, radius: number, up: boolean): string {
  const h = Math.max(0, height);
  const r = Math.min(radius, width / 2, h);
  if (h <= 0) return "";
  if (up) {
    // Rounded at the top, square at the baseline.
    return `M${round(x)},${round(y + h)}V${round(y + r)}Q${round(x)},${round(y)} ${round(x + r)},${round(y)}H${round(x + width - r)}Q${round(x + width)},${round(y)} ${round(x + width)},${round(y + r)}V${round(y + h)}Z`;
  }
  // Rounded at the bottom, square at the baseline.
  return `M${round(x)},${round(y)}V${round(y + h - r)}Q${round(x)},${round(y + h)} ${round(x + r)},${round(y + h)}H${round(x + width - r)}Q${round(x + width)},${round(y + h)} ${round(x + width)},${round(y + h - r)}V${round(y)}Z`;
}

/** Straight segments through the points. */
export function linePath(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${round(p.x)} ${round(p.y)}`).join(" ");
}

/** A filled ring segment (annular sector) from `start` to `end` degrees, clockwise. */
export function ringSegment(cx: number, cy: number, inner: number, outer: number, start: number, end: number): string {
  const sweep = Math.min(359.99, Math.max(0, end - start));
  const stop = start + sweep;
  const large = sweep > 180 ? 1 : 0;
  const o1 = polar(cx, cy, outer, start);
  const o2 = polar(cx, cy, outer, stop);
  const i1 = polar(cx, cy, inner, stop);
  const i2 = polar(cx, cy, inner, start);
  return [
    `M${round(o1.x)},${round(o1.y)}`,
    `A${outer},${outer} 0 ${large} 1 ${round(o2.x)},${round(o2.y)}`,
    `L${round(i1.x)},${round(i1.y)}`,
    `A${inner},${inner} 0 ${large} 0 ${round(i2.x)},${round(i2.y)}`,
    "Z",
  ].join(" ");
}

/**
 * Axis steps whose label isn't already on the axis: close values such as 1,01,000
 * and 1,02,000 can shorten to the same text. Hidden amounts have no digits, so
 * they are left as they are.
 */
export function distinctTicks(ticks: number[], format: (value: number) => string): number[] {
  const seen = new Set<string>();
  return ticks.filter((t) => {
    const text = format(t);
    if (!/\d/.test(text)) return true;
    if (seen.has(text)) return false;
    seen.add(text);
    return true;
  });
}
