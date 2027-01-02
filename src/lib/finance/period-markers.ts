import { subDays } from "date-fns";
import { financeDayKey } from "./dates";

/**
 * The text that marks interest as recorded for a period, in the form written now.
 * It names the period's first and last day in India, as a server on UTC always did.
 */
export function periodMarker(prefix: string, id: string, start: Date, end: Date) {
  return [prefix, id, financeDayKey(start), financeDayKey(end)].join(":");
}

/**
 * Every form a period's marker may have been saved in. A server on India time
 * used to write each day one early, so those count too: interest recorded before
 * must never be offered again.
 */
export function savedPeriodMarkers(prefix: string, id: string, start: Date, end: Date) {
  return [start, subDays(start, 1)].flatMap((from) =>
    [end, subDays(end, 1)].map((to) => periodMarker(prefix, id, from, to)),
  );
}
