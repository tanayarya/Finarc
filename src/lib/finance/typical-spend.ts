export interface DatedAmount {
  occurredAt: Date;
  amount: number;
}

const DAY_MS = 86_400_000;
const WINDOW = 30;

/**
 * Usual spending over 30 days: the middle one of the last three 30-day windows,
 * so a single big purchase doesn't pass for a habit. With less history, only
 * full windows count; under two weeks of history there is nothing to go on (0).
 */
export function typicalMonthly(rows: DatedAmount[], historyStart: Date | null, now = new Date()): number {
  if (!historyStart) return 0;
  const days = Math.floor((now.getTime() - historyStart.getTime()) / DAY_MS);
  if (days < 14) return 0;

  const windows = Math.min(3, Math.floor(days / WINDOW));
  const recent = (fromDaysAgo: number, toDaysAgo: number) =>
    rows
      .filter((row) => {
        const age = (now.getTime() - row.occurredAt.getTime()) / DAY_MS;
        return age >= toDaysAgo && age < fromDaysAgo;
      })
      .reduce((sum, row) => sum + row.amount, 0);

  if (windows === 0) return Math.max(0, (recent(days + 1, 0) / days) * WINDOW);
  const totals = Array.from({ length: windows }, (_, i) => recent((i + 1) * WINDOW, i * WINDOW)).sort((a, b) => a - b);
  const mid = Math.floor(totals.length / 2);
  const median = totals.length % 2 === 1 ? totals[mid] : (totals[mid - 1] + totals[mid]) / 2;
  return Math.max(0, median);
}
