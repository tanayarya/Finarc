"use client";

import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker } from "react-day-picker";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

/** Years offered in the jump list, either side of today (long loans, PF, old holdings). */
const YEARS_AROUND = 40;

/** The first selected day, whatever the selection mode. */
function firstSelected(props: CalendarProps): Date | undefined {
  const selected = (props as { selected?: unknown }).selected;
  if (selected instanceof Date) return selected;
  if (Array.isArray(selected)) return selected.find((d): d is Date => d instanceof Date);
  if (selected && typeof selected === "object" && "from" in selected) {
    const from = (selected as { from?: unknown }).from;
    return from instanceof Date ? from : undefined;
  }
  return undefined;
}

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  const selected = firstSelected(props);
  const year = new Date().getFullYear();
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      // Month and year are lists, so any date is two taps away; the arrows still step by month.
      captionLayout="dropdown-buttons"
      fromYear={Math.min(year - YEARS_AROUND, selected?.getFullYear() ?? year)}
      toYear={Math.max(year + YEARS_AROUND, selected?.getFullYear() ?? year)}
      // Open on the date already picked rather than on today.
      defaultMonth={selected}
      className={cn("p-3", className)}
      classNames={{
        months: "flex flex-col sm:flex-row space-y-4 sm:space-x-4 sm:space-y-0",
        month: "space-y-4",
        caption: "flex justify-center pt-1 relative items-center",
        caption_label: "flex items-center gap-1 text-sm font-medium",
        caption_dropdowns: "flex items-center gap-0.5",
        dropdown_month:
          "relative rounded-lg px-1.5 py-1 transition-colors hover:bg-accent [&:has(select:focus-visible)]:ring-2 [&:has(select:focus-visible)]:ring-ring",
        dropdown_year:
          "relative rounded-lg px-1.5 py-1 transition-colors hover:bg-accent [&:has(select:focus-visible)]:ring-2 [&:has(select:focus-visible)]:ring-ring",
        // The native list sits invisibly over its label: it opens the phone's own picker.
        dropdown: "absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none bg-popover text-base text-popover-foreground opacity-0",
        vhidden: "sr-only",
        nav: "space-x-1 flex items-center",
        nav_button: cn(
          buttonVariants({ variant: "outline" }),
          "h-7 w-7 bg-transparent p-0 opacity-50 hover:opacity-100"
        ),
        nav_button_previous: "absolute left-1",
        nav_button_next: "absolute right-1",
        table: "w-full border-collapse space-y-1",
        head_row: "flex",
        head_cell:
          "text-muted-foreground rounded-md w-8 font-normal text-[0.8rem]",
        row: "flex w-full mt-2",
        cell: "h-8 w-8 text-center text-sm p-0 relative [&:has([aria-selected])]:bg-accent first:[&:has([aria-selected])]:rounded-l-md last:[&:has([aria-selected])]:rounded-r-md focus-within:relative focus-within:z-20",
        day: cn(
          buttonVariants({ variant: "ghost" }),
          "h-8 w-8 p-0 font-normal aria-selected:opacity-100"
        ),
        day_range_end: "day-range-end",
        day_selected:
          "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground focus:bg-primary focus:text-primary-foreground",
        day_today: "bg-accent text-accent-foreground",
        day_outside:
          "day-outside text-muted-foreground opacity-50 aria-selected:bg-accent/50 aria-selected:text-muted-foreground aria-selected:opacity-30",
        day_disabled: "text-muted-foreground opacity-50",
        day_range_middle:
          "aria-selected:bg-accent aria-selected:text-accent-foreground",
        day_hidden: "invisible",
        ...classNames,
      }}
      components={{
        IconLeft: () => <ChevronLeft className="h-4 w-4" />,
        IconRight: () => <ChevronRight className="h-4 w-4" />,
        IconDropdown: () => <ChevronDown className="h-3 w-3 text-muted-foreground" />,
      }}
      {...props}
    />
  );
}
Calendar.displayName = "Calendar";

export { Calendar };
