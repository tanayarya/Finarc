import {
  startOfDay,
  endOfDay,
  subDays,
  addDays,
  addWeeks,
  addMonths,
  addYears,
  getDaysInMonth,
  setDate,
} from "date-fns";

export type DateRangeKind = "WEEK" | "MONTH" | "YEAR" | "CUSTOM";
const FINANCE_TIME_ZONE = "Asia/Kolkata";
const FINANCE_TZ_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const financeDayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: FINANCE_TIME_ZONE,
});
const financeMonthFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: FINANCE_TIME_ZONE,
});

export interface DateRange {
  from: Date;
  to: Date;
  kind: DateRangeKind;
  label: string;
}

export function rangeForKind(
  kind: DateRangeKind,
  custom?: { from?: Date; to?: Date }
): DateRange {
  const now = new Date();
  const parts = financeParts(now);
  switch (kind) {
    case "WEEK":
      return {
        from: financeDate(parts.year, parts.month, parts.day - 6),
        to: financeDate(parts.year, parts.month, parts.day, true),
        kind,
        label: "Last 7 days",
      };
    case "MONTH":
      return {
        from: financeDate(parts.year, parts.month, 1),
        to: financeDate(parts.year, parts.month + 1, 0, true),
        kind,
        label: "This month",
      };
    case "YEAR":
      return {
        from: financeDate(parts.year, 0, 1),
        to: financeDate(parts.year, 11, 31, true),
        kind,
        label: "This year",
      };
    case "CUSTOM": {
      const a = custom?.from ?? subDays(now, 30);
      const b = custom?.to ?? now;
      const from = startOfFinanceDay(a <= b ? a : b);
      const to = endOfFinanceDay(a <= b ? b : a);
      return { from, to, kind, label: financeRangeLabel(from, to) };
    }
  }
}

const RANGE_KINDS: readonly string[] = ["WEEK", "MONTH", "YEAR", "CUSTOM"] satisfies DateRangeKind[];

/** The range a request asks for with `kind`, `from` and `to`. An unknown kind means `fallback`. */
export function rangeFromParams(params: URLSearchParams, fallback: DateRangeKind = "MONTH"): DateRange {
  const kind = params.get("kind");
  return rangeForKind(kind && RANGE_KINDS.includes(kind) ? (kind as DateRangeKind) : fallback, {
    from: readDate(params.get("from")),
    to: readDate(params.get("to")),
  });
}

function readDate(value: string | null) {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("That date isn't valid");
  return date;
}

export function previousRange(range: DateRange): DateRange {
  switch (range.kind) {
    case "WEEK":
      return {
        from: subDays(range.from, 7),
        to: subDays(range.to, 7),
        kind: range.kind,
        label: "Previous week",
      };
    case "MONTH": {
      const parts = financeParts(range.from);
      const from = financeDate(parts.year, parts.month - 1, 1);
      return {
        from,
        to: financeDate(parts.year, parts.month, 0, true),
        kind: range.kind,
        label: "Previous month",
      };
    }
    case "YEAR": {
      const parts = financeParts(range.from);
      const from = financeDate(parts.year - 1, 0, 1);
      return {
        from,
        to: financeDate(parts.year - 1, 11, 31, true),
        kind: range.kind,
        label: "Previous year",
      };
    }
    case "CUSTOM":
    default: {
      const span =
        Math.floor(
          (range.to.getTime() - range.from.getTime()) / (1000 * 60 * 60 * 24)
        ) + 1;
      return {
        from: subDays(range.from, span),
        to: subDays(range.to, span),
        kind: "CUSTOM",
        label: "Previous period",
      };
    }
  }
}

/**
 * The next date of a repeating rule. `startedOn` brings a rule set for the 29th
 * to 31st back to its day after a shorter month. Only a date resting on the end
 * of its month is moved, so a rule that runs on another day by now stays there.
 */
export function nextOccurrence(
  current: Date,
  frequency: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY",
  interval = 1,
  startedOn?: Date
): Date {
  const next = step(current, frequency, interval);
  if (!startedOn || (frequency !== "MONTHLY" && frequency !== "YEARLY")) return next;
  const day = startedOn.getDate();
  if (day <= current.getDate() || current.getDate() !== getDaysInMonth(current)) return next;
  return setDate(next, Math.min(day, getDaysInMonth(next)));
}

function step(current: Date, frequency: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY", interval: number) {
  switch (frequency) {
    case "DAILY":
      return addDays(current, interval);
    case "WEEKLY":
      return addWeeks(current, interval);
    case "MONTHLY":
      return addMonths(current, interval);
    case "YEARLY":
      return addYears(current, interval);
  }
}

export function startOfFinanceDay(date: Date) {
  const parts = financeParts(date);
  return financeDate(parts.year, parts.month, parts.day);
}

export function endOfFinanceDay(date: Date) {
  const parts = financeParts(date);
  return financeDate(parts.year, parts.month, parts.day, true);
}

export function financeDayKey(date: Date) {
  const { year, month, day } = financeParts(date);
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

export function financeMonthKey(date: Date) {
  const { year, month } = financeParts(date);
  return `${year}-${pad(month + 1)}`;
}

export function financeDayLabel(date: Date) {
  return financeDayFormatter.format(date);
}

export function financeMonthLabel(date: Date) {
  return financeMonthFormatter.format(date);
}

/**
 * A range in words, always with its year: "2025", "Mar 2026", "Nov 5, 2026",
 * "Mar 10 – Apr 20, 2026". `short` leaves the days out, for narrow screens.
 */
export function financeRangeLabel(from: Date, to: Date, { short = false }: { short?: boolean } = {}) {
  const a = financeParts(from);
  const b = financeParts(to);
  const wholeMonths = a.day === 1 && b.day === financeParts(financeDate(b.year, b.month + 1, 0)).day;
  if (wholeMonths && a.month === 0 && b.month === 11) return a.year === b.year ? `${a.year}` : `${a.year} – ${b.year}`;
  if (wholeMonths || short) {
    const start = financeMonthLabel(from);
    const end = financeMonthLabel(to);
    if (start === end) return start;
    return a.year === b.year ? `${start.slice(0, 3)} – ${end}` : `${start} – ${end}`;
  }
  const end = `${financeDayLabel(to)}, ${b.year}`;
  if (financeDayKey(from) === financeDayKey(to)) return end;
  return `${financeDayLabel(from)}${a.year === b.year ? "" : `, ${a.year}`} – ${end}`;
}

/**
 * The finance day with the same date as a day picked on a calendar. Calendars
 * hand back midnight where the browser is, which can be the day before in India.
 */
export function financeDayOf(picked: Date) {
  return financeDate(picked.getFullYear(), picked.getMonth(), picked.getDate());
}

/** Days a range covers, counting both ends. */
export function financeDayCount(from: Date, to: Date) {
  return Math.round((startOfFinanceDay(to).getTime() - startOfFinanceDay(from).getTime()) / DAY_MS) + 1;
}

export function eachFinanceDay(from: Date, to: Date) {
  const start = financeParts(from);
  const end = financeParts(to);
  let cursor = Date.UTC(start.year, start.month, start.day);
  const last = Date.UTC(end.year, end.month, end.day);
  const days: Date[] = [];

  while (cursor <= last) {
    const date = new Date(cursor);
    days.push(financeDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    cursor += DAY_MS;
  }

  return days;
}

export function eachFinanceMonth(from: Date, to: Date) {
  const start = financeParts(from);
  const end = financeParts(to);
  const months: Date[] = [];
  let year = start.year;
  let month = start.month;

  while (year < end.year || (year === end.year && month <= end.month)) {
    months.push(financeDate(year, month, 1));
    month += 1;
    if (month > 11) {
      month = 0;
      year += 1;
    }
  }

  return months;
}

function financeParts(date: Date) {
  const shifted = new Date(date.getTime() + FINANCE_TZ_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
  };
}

function financeDate(year: number, month: number, day: number, end = false) {
  return new Date(
    Date.UTC(
      year,
      month,
      day,
      end ? 23 : 0,
      end ? 59 : 0,
      end ? 59 : 0,
      end ? 999 : 0
    ) - FINANCE_TZ_OFFSET_MS
  );
}

/** First and last instant of a calendar month in the finance time zone (month is 0-based). */
export function financeMonthRange(year: number, month: number) {
  return { from: financeDate(year, month, 1), to: financeDate(year, month + 1, 0, true) };
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export { startOfDay, endOfDay };
