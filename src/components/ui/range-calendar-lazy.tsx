"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { whenIdle } from "@/lib/when-idle";

const load = () => import("./range-calendar").then((m) => m.RangeCalendar);

/** The range calendar, fetched once the page has settled rather than with it. */
export const RangeCalendar = dynamic(load, {
  ssr: false,
  loading: () => <div className="h-[22rem] w-64" aria-busy="true" aria-label="Loading calendar" />,
});

/** Call from the component that opens the calendar, so it is ready before the first tap. */
export function usePreloadRangeCalendar() {
  React.useEffect(() => whenIdle(load), []);
}
