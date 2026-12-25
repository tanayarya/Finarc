"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** A single-value slider on the native range input, so touch, keys and screen readers all work. */
export function Slider({
  value,
  min = 0,
  max,
  step = 1,
  onChange,
  label,
  valueText,
  color = "hsl(var(--brand))",
  className,
}: {
  value: number;
  min?: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  label: string;
  valueText?: string;
  color?: string;
  className?: string;
}) {
  const share = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={label}
      aria-valuetext={valueText}
      style={{
        // The thumb is 22px wide and stays inside the track, so the fill is measured from its centre.
        background: `linear-gradient(to right, ${color} calc(11px + (100% - 22px) * ${share / 100}), hsl(var(--muted)) 0) center / 100% 6px no-repeat`,
      }}
      className={cn(
        "h-8 w-full cursor-pointer touch-pan-y appearance-none rounded-full outline-none",
        "[&::-webkit-slider-thumb]:h-[22px] [&::-webkit-slider-thumb]:w-[22px] [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-card [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:transition-transform active:[&::-webkit-slider-thumb]:scale-110",
        "[&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-card [&::-moz-range-thumb]:bg-foreground",
        "focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    />
  );
}
