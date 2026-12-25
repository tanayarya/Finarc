"use client";

import * as React from "react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

export interface MonthTile {
  key: string;
  /** Share of this month's payment that is interest, 0 to 1. */
  interest: number;
  /** Not needed any more under the plan being tried. */
  dropped: boolean;
  /** Shown at the start of a row. */
  rowLabel: string;
  description: string;
}

/**
 * A loan as the payments still to make, one tile a month. The part of a tile
 * that is interest is filled in a second colour, and tiles that a bigger
 * payment makes unnecessary empty out from the end.
 */
export function MonthTiles({
  tiles,
  principalColor,
  interestColor,
  activeIndex,
  onActiveChange,
  label,
}: {
  tiles: MonthTile[];
  principalColor: string;
  interestColor: string;
  activeIndex: number | null;
  onActiveChange: (index: number | null) => void;
  label: string;
}) {
  const [ref, size] = useElementSize<HTMLDivElement>();
  const wide = size.width >= 560;
  const columns = wide && tiles.length > 36 ? 24 : 12;
  const rows = Math.ceil(tiles.length / columns);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const at = activeIndex ?? -1;
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
    if (step) {
      e.preventDefault();
      onActiveChange(Math.min(tiles.length - 1, Math.max(0, at + step)));
    } else if (e.key === "Escape") onActiveChange(null);
  };
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const at = (e.target as HTMLElement).closest<HTMLElement>("[data-tile]")?.dataset.tile;
    if (at !== undefined) onActiveChange(Number(at));
  };

  return (
    <div
      ref={ref}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Use the arrow keys to read each month.`}
      onKeyDown={onKeyDown}
      onPointerMove={pick}
      onPointerDown={pick}
      onPointerLeave={() => onActiveChange(null)}
      onBlur={() => onActiveChange(null)}
      className="space-y-1 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {size.width > 0
        ? Array.from({ length: rows }, (_, row) => {
            const slice = tiles.slice(row * columns, (row + 1) * columns);
            return (
              <div key={row} className="flex items-center gap-2" aria-hidden>
                <span className="tabular w-9 shrink-0 text-[10px] text-muted-foreground">{slice[0].rowLabel}</span>
                <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                  {slice.map((t, i) => {
                    const at = row * columns + i;
                    return (
                      <span
                        key={t.key}
                        data-tile={at}
                        className={cn(
                          "relative overflow-hidden rounded-[5px] transition-[transform,box-shadow] duration-200",
                          !wide ? "h-[18px]" : columns === 12 ? "h-[30px]" : "h-6",
                          t.dropped && "shadow-[inset_0_0_0_1px_hsl(var(--muted-foreground)/0.35)]",
                          activeIndex === at && "scale-110 shadow-[0_0_0_2px_hsl(var(--foreground))]",
                        )}
                      >
                        <span
                          className="absolute inset-0 transition-[opacity,transform] duration-300 ease-out"
                          style={{
                            background: `linear-gradient(to bottom, ${interestColor} ${t.interest * 100}%, ${principalColor} 0)`,
                            opacity: t.dropped ? 0 : 1,
                            transform: t.dropped ? "scale(0.4)" : "none",
                          }}
                        />
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })
        : null}
      <span className="sr-only" aria-live="polite">
        {activeIndex !== null ? tiles[activeIndex]?.description : ""}
      </span>
    </div>
  );
}
