import { financeDayOf, financeRangeLabel } from "@/lib/finance/dates";

/** First and last day of a range, as picked on a calendar. */
export interface DaySpan {
  from: Date;
  to: Date;
}

/** A picked span in words; `short` leaves the days out. */
export function spanLabel(span: DaySpan, options?: { short?: boolean }) {
  return financeRangeLabel(financeDayOf(span.from), financeDayOf(span.to), options);
}
