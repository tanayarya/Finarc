"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * A date button that opens the calendar and closes once a day is picked.
 * Tapping the day already picked keeps it.
 */
export function DatePicker({
  value,
  onChange,
  placeholder = "Select date",
  invalid = false,
  className,
  ...rest
}: {
  value: Date | string | null | undefined;
  onChange: (date: Date) => void;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
  id?: string;
  "aria-describedby"?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const date = value ? new Date(value) : undefined;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          aria-invalid={invalid || undefined}
          className={cn(
            "w-full justify-start rounded-xl px-3 text-left font-normal",
            !date && "text-muted-foreground",
            invalid && "border-destructive",
            className,
          )}
          {...rest}
        >
          <CalendarIcon className="h-4 w-4" />
          <span className="truncate">{date ? format(date, "PP") : placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={date}
          onSelect={(picked) => {
            if (picked) onChange(picked);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
