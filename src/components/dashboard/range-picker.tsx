"use client";

import * as React from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { motion } from "motion/react";

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type RangeKind = "WEEK" | "MONTH" | "YEAR" | "CUSTOM";

export interface RangeValue {
  kind: RangeKind;
  from?: Date;
  to?: Date;
}

interface Props {
  value: RangeValue;
  onChange: (v: RangeValue) => void;
  className?: string;
}

const OPTIONS: Array<{ value: Exclude<RangeKind, "CUSTOM">; label: string }> = [
  { value: "WEEK", label: "Week" },
  { value: "MONTH", label: "Month" },
  { value: "YEAR", label: "Year" },
];

/** Two months side by side only where there is room for them. */
function useWideCalendar() {
  const [wide, setWide] = React.useState(true);
  React.useEffect(() => {
    const query = window.matchMedia("(min-width: 640px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return wide;
}

/**
 * Week / Month / Year plus a custom range, on one row at every width: on
 * phones the segments share the row and the custom button shrinks to its icon
 * until a range is picked.
 */
export function RangePicker({ value, onChange, className }: Props) {
  const pillId = React.useId();
  const wide = useWideCalendar();
  const customLabel =
    value.kind === "CUSTOM" && value.from
      ? `${format(value.from, "MMM d")}${value.to ? ` – ${format(value.to, "MMM d")}` : ""}`
      : null;

  return (
    <div className={cn("flex w-full items-center gap-2 sm:w-auto", className)}>
      <Tabs
        value={value.kind === "CUSTOM" ? "" : value.kind}
        onValueChange={(v) => v && onChange({ kind: v as RangeKind })}
        className="min-w-0 flex-1 sm:flex-none"
      >
        <TabsList className="w-full sm:w-auto">
          {OPTIONS.map((option) => {
            const active = value.kind === option.value;
            return (
              <TabsTrigger
                key={option.value}
                value={option.value}
                className="relative min-w-0 px-2.5 data-[state=active]:bg-transparent sm:min-w-[4.5rem] sm:px-3.5"
              >
                {active ? (
                  <motion.span
                    layoutId={`range-pill-${pillId}`}
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    className="absolute inset-0 rounded-full bg-foreground"
                  />
                ) : null}
                <span className={cn("relative transition-colors", active && "text-background")}>{option.label}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
      </Tabs>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant={value.kind === "CUSTOM" ? "default" : "outline"}
            size="sm"
            className={cn("h-10 shrink-0 gap-1.5", customLabel ? "px-3.5 sm:px-4" : "w-10 px-0 sm:w-auto sm:px-4")}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
            {customLabel ?? (
              <>
                <span className="sr-only sm:not-sr-only">Custom</span>
              </>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto rounded-2xl p-0">
          <Calendar
            mode="range"
            numberOfMonths={wide ? 2 : 1}
            selected={value.kind === "CUSTOM" && value.from ? { from: value.from, to: value.to } : undefined}
            onSelect={(r) =>
              onChange({
                kind: "CUSTOM",
                from: r?.from,
                to: r?.to,
              })
            }
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function buildRangeQuery(value: RangeValue) {
  const params = new URLSearchParams();
  params.set("kind", value.kind);
  if (value.kind === "CUSTOM") {
    if (value.from) params.set("from", value.from.toISOString());
    if (value.to) params.set("to", value.to.toISOString());
  }
  return params.toString();
}
