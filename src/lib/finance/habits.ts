export interface Habit {
  id: string;
  name: string;
  color: string | null;
  values: number[];
  /** A typical month lately (middle of the last three). */
  recent: number;
  /** A typical month before that; null without at least three earlier months. */
  before: number | null;
  /** recent − before. */
  delta: number;
}

/** Months a category must show up in, as a share of all months, to count as a habit. */
const REGULAR = 0.5;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Splits spending into habits (there most months, ranked by how much they grew)
 * and one-offs such as a trip or a yearly premium, which have no trend to read.
 * Middle values are used so a single big month doesn't pass for growth.
 */
export function findHabits(categories: Array<Pick<Habit, "id" | "name" | "color" | "values">>) {
  const habits: Habit[] = [];
  const occasional: string[] = [];
  for (const c of categories) {
    const active = c.values.filter((v) => v > 0).length;
    if (active === 0) continue;
    if (active < c.values.length * REGULAR) {
      occasional.push(c.name);
      continue;
    }
    const recent = median(c.values.slice(-3));
    const earlier = c.values.slice(0, -3);
    const before = earlier.length >= 3 ? median(earlier) : null;
    habits.push({ ...c, recent, before, delta: before === null ? 0 : recent - before });
  }
  habits.sort((a, b) => b.delta - a.delta || b.recent - a.recent);
  return { habits, occasional };
}

/** A month this many times the next biggest is a one-off bill, not a habit. */
const ONE_OFF = 3;
/** The usual range is never drawn thinner than this share either side of its middle. */
const THINNEST = 0.04;

export interface HabitYear {
  /** Spending on all the habits together, month by month, without the one-offs. */
  totals: number[];
  /** Where the middle half of the months before the last three fell. */
  low: number;
  high: number;
  oneOffs: Array<{ month: number; name: string; amount: number }>;
}

/**
 * Several habits as one year. A one-off (say a hospital bill) is counted at that
 * habit's usual level instead, and listed, so it neither hides nor fakes a trend.
 */
export function habitYear(habits: Habit[], recentMonths = 3): HabitYear {
  const n = habits[0]?.values.length ?? 0;
  const totals = Array.from({ length: n }, () => 0);
  const oneOffs: HabitYear["oneOffs"] = [];
  for (const h of habits) {
    const [biggest = 0, next = 0] = [...h.values].sort((a, b) => b - a);
    const cut = next > 0 && biggest > next * ONE_OFF ? h.values.indexOf(biggest) : -1;
    if (cut !== -1) oneOffs.push({ month: cut, name: h.name, amount: biggest });
    h.values.forEach((v, i) => (totals[i] += i === cut ? (h.before ?? h.recent) : v));
  }

  const earlier = totals.slice(0, Math.max(0, n - recentMonths)).sort((a, b) => a - b);
  if (earlier.length === 0) return { totals, low: 0, high: 0, oneOffs };
  const at = (share: number) => {
    const place = (earlier.length - 1) * share;
    const below = earlier[Math.floor(place)];
    return below + (earlier[Math.ceil(place)] - below) * (place % 1);
  };
  const middle = at(0.5);
  return {
    totals,
    low: Math.min(at(0.25), middle * (1 - THINNEST)),
    high: Math.max(at(0.75), middle * (1 + THINNEST)),
    oneOffs: oneOffs.sort((a, b) => b.amount - a.amount),
  };
}
