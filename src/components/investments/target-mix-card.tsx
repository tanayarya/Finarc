"use client";

import * as React from "react";
import useSWR from "swr";
import { motion, useReducedMotion } from "motion/react";
import { Check, Minus, Plus, SlidersVertical } from "lucide-react";
import { toast } from "sonner";
import { ASSET_CLASS_LIST, getAssetClassLabel } from "@/lib/finance/asset-classes";
import { toWholePercents, type TargetMix } from "@/lib/finance/target-mix";
import { Masked, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { clamp } from "@/components/charts/geometry";
import { cn } from "@/lib/utils";
import { classColor } from "./class-style";
import type { HoldingItem } from "./investments-overview";

const TRACK = 168;
/** Faders grow with a taller card, up to here. */
const TRACK_MAX = 300;
/** Within this many points of the target counts as on target. */
const CLOSE = 2;
const KEY = "/api/investments/targets";

const ceil10 = (v: number) => Math.min(100, Math.ceil(v / 10) * 10);
const drift = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/**
 * The mix as a mixing desk: each asset class is a channel, its level is what you
 * hold and its handle is where you want it. Dragging a handle sets the target.
 */
export function TargetMixCard({
  holdings,
  index = 0,
  className,
}: {
  holdings: HoldingItem[];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { data, error, mutate } = useSWR<{ targets: TargetMix | null }>(KEY);
  const [draft, setDraft] = React.useState<Record<string, number> | null>(null);
  const [saving, setSaving] = React.useState(false);

  const { held, total } = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const h of holdings) {
      if (h.currentValue > 0) map.set(h.assetClass, (map.get(h.assetClass) ?? 0) + h.currentValue);
    }
    return { held: map, total: [...map.values()].reduce((s, v) => s + v, 0) };
  }, [holdings]);
  if (total <= 0 || (error && !data)) return null;

  const saved = data?.targets ?? null;
  const editing = draft !== null;
  const targets = draft ?? saved;
  const classes = [...new Set([...held.keys(), ...Object.keys(targets ?? {})])].sort(
    (a, b) => (held.get(b) ?? 0) - (held.get(a) ?? 0) || a.localeCompare(b),
  );
  const actual = (cls: string) => ((held.get(cls) ?? 0) / total) * 100;
  const top = Math.max(...classes.map((c) => Math.max(actual(c), targets?.[c] ?? 0)));
  const scale = Math.max(editing ? 50 : 20, ceil10(top + 5));

  const sum = draft ? Object.values(draft).reduce((s, v) => s + v, 0) : 100;
  const lagging = saved
    ? classes
        .map((cls) => ({ cls, gap: actual(cls) - (saved[cls] ?? 0) }))
        .sort((a, b) => a.gap - b.gap)[0]
    : null;
  const addable = ASSET_CLASS_LIST.filter((c) => !classes.includes(c.value));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch(KEY, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targets: Object.fromEntries(Object.entries(draft).filter(([, v]) => v > 0)) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? "Couldn't save the target");
      await mutate(body.data, { revalidate: false });
      setDraft(null);
      toast.success("Target saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <WidgetCard index={index} label="Target mix" className={className}>
      <WidgetHeader
        icon={<SlidersVertical />}
        tint="pink"
        title="Target mix"
        subtitle={editing ? "Drag each handle to where you want it" : saved ? "Bars are now, lines are the goal" : "What you hold now"}
        action={
          !editing && data ? (
            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-full px-3 text-xs"
              onClick={() =>
                setDraft(
                  saved
                    ? { ...Object.fromEntries(classes.map((c) => [c, 0])), ...saved }
                    : { ...Object.fromEntries(classes.map((c) => [c, 0])), ...toWholePercents(Object.fromEntries(held)) },
                )
              }
            >
              {saved ? "Edit" : "Set target"}
            </Button>
          ) : null
        }
      />

      <div className="-mx-1 mt-5 flex flex-1 overflow-x-auto px-1 pb-1 no-scrollbar">
        <ul className="flex min-w-full flex-1 justify-between gap-2">
          {classes.map((cls, i) => (
            <Channel
              key={cls}
              cls={cls}
              actual={actual(cls)}
              target={targets?.[cls] ?? (targets ? 0 : null)}
              scale={scale}
              editing={editing}
              delay={0.2 + i * 0.05}
              onChange={(v) => setDraft((d) => (d ? { ...d, [cls]: v } : d))}
            />
          ))}
        </ul>
      </div>

      <div className="mt-auto pt-4">
        {editing ? (
          <div className="rounded-2xl bg-muted px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13px] font-medium" aria-live="polite">
                <span className="tabular">{sum}%</span>
                <span className={cn("ml-1.5 text-xs", sum === 100 ? "text-positive" : "text-caution")}>
                  {sum === 100 ? "adds up" : sum < 100 ? `${100 - sum} left to place` : `${sum - 100} over`}
                </span>
              </p>
              <div className="flex items-center gap-1.5">
                {addable.length > 0 ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" className="h-8 rounded-full px-2.5 text-xs">
                        <Plus className="mr-1 h-3.5 w-3.5" /> Add
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {addable.map((c) => (
                        <DropdownMenuItem key={c.value} onSelect={() => setDraft((d) => (d ? { ...d, [c.value]: 5 } : d))}>
                          {c.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
                {sum !== 100 && sum > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-full px-2.5 text-xs"
                    onClick={() => setDraft((d) => (d ? { ...Object.fromEntries(Object.keys(d).map((k) => [k, 0])), ...toWholePercents(d) } : d))}
                  >
                    Even out
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" className="rounded-full" onClick={() => setDraft(null)} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" className="rounded-full" onClick={save} disabled={saving || sum !== 100}>
                Save target
              </Button>
            </div>
          </div>
        ) : saved && lagging ? (
          <div className="flex items-center gap-3 rounded-2xl bg-muted px-3.5 py-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: classColor(lagging.cls) }} aria-hidden />
            {lagging.gap < -CLOSE ? (
              <p className="min-w-0 text-[13px] leading-snug">
                <span className="font-medium">{getAssetClassLabel(lagging.cls)}</span>
                <span className="text-muted-foreground"> is furthest below your target, by </span>
                <Masked className="tabular font-medium">{money.compact((-lagging.gap / 100) * total)}</Masked>
              </p>
            ) : (
              <p className="text-[13px] font-medium">Everything is close to your target.</p>
            )}
          </div>
        ) : data ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Set the mix you want, and this shows which part has drifted away from it.
          </p>
        ) : null}
      </div>
    </WidgetCard>
  );
}

function Channel({
  cls,
  actual,
  target,
  scale,
  editing,
  delay,
  onChange,
}: {
  cls: string;
  actual: number;
  target: number | null;
  scale: number;
  editing: boolean;
  delay: number;
  onChange: (value: number) => void;
}) {
  const reduce = useReducedMotion();
  // The scale can grow while a handle moves; hold it still for the length of a drag.
  const drag = React.useRef<number | null>(null);
  const [frozen, setFrozen] = React.useState<number | null>(null);
  const max = frozen ?? scale;
  const color = classColor(cls);
  const label = getAssetClassLabel(cls);
  const gap = target === null ? null : actual - target;
  const off = gap !== null && Math.abs(gap) > CLOSE;
  const height = (v: number) => `${(clamp(v, 0, max) / max) * 100}%`;

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    onChange(Math.round(clamp((rect.bottom - e.clientY) / rect.height, 0, 1) * (drag.current ?? max)));
  };
  const release = () => {
    drag.current = null;
    setFrozen(null);
  };

  return (
    <li className="flex min-w-[52px] flex-1 flex-col items-center">
      <div
        className={cn(
          "relative w-full max-w-[52px] flex-1 rounded-2xl bg-muted outline-none",
          editing && "cursor-ns-resize touch-none focus-visible:ring-2 focus-visible:ring-ring",
        )}
        style={{ minHeight: TRACK, maxHeight: TRACK_MAX }}
        {...(editing
          ? {
              role: "slider",
              tabIndex: 0,
              "aria-label": `${label} target`,
              "aria-orientation": "vertical" as const,
              "aria-valuemin": 0,
              "aria-valuemax": 100,
              "aria-valuenow": target ?? 0,
              "aria-valuetext": `${target ?? 0}%, holding ${actual.toFixed(1)}%`,
              onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                drag.current = scale;
                setFrozen(scale);
                move(e);
              },
              onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
                if (drag.current !== null) move(e);
              },
              onPointerUp: release,
              onPointerCancel: release,
              onKeyDown: (e: React.KeyboardEvent) => {
                const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
                if (!step) return;
                e.preventDefault();
                onChange(clamp((target ?? 0) + step, 0, 100));
              },
            }
          : { role: "img", "aria-label": `${label}: holding ${actual.toFixed(1)}%${target === null ? "" : `, target ${target}%`}` })}
      >
        <div className="absolute inset-0 overflow-hidden rounded-2xl">
          {/* The part still missing. */}
          {target !== null && target > actual ? (
            <div
              className="absolute inset-x-0"
              style={{
                bottom: height(actual),
                height: height(target - actual),
                opacity: 0.45,
                background: `repeating-linear-gradient(45deg, ${color} 0 1.5px, transparent 1.5px 6px)`,
              }}
            />
          ) : null}
          <motion.div
            className="absolute inset-x-0 bottom-0"
            style={{ background: color, opacity: editing ? 0.5 : 0.85 }}
            initial={reduce ? false : { height: 0 }}
            animate={{ height: height(actual) }}
            transition={{ type: "spring", stiffness: 140, damping: 20, delay: editing ? 0 : delay }}
          />
        </div>
        {target !== null ? (
          <motion.div
            className="pointer-events-none absolute -inset-x-0.5"
            initial={false}
            animate={{ bottom: height(target) }}
            transition={frozen !== null ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 30 }}
          >
            {editing ? (
              <span className="tabular absolute inset-x-0 grid h-6 translate-y-1/2 place-items-center rounded-lg bg-foreground text-[11px] font-semibold text-background [bottom:0]">
                {target}%
              </span>
            ) : (
              <span className="absolute inset-x-0 bottom-0 h-[3px] translate-y-1/2 rounded-full bg-foreground shadow-[0_0_0_2px_hsl(var(--card))]" />
            )}
          </motion.div>
        ) : null}
      </div>
      <p className="tabular mt-3 text-[13px] font-semibold leading-none">{actual.toFixed(actual < 10 ? 1 : 0)}%</p>
      <p className="mt-1 line-clamp-2 h-7 text-center text-[11px] leading-tight text-muted-foreground">{label}</p>
      {editing ? (
        <div className="mt-1 flex gap-1">
          {([-1, 1] as const).map((step) => (
            <button
              key={step}
              type="button"
              aria-label={`${step > 0 ? "Raise" : "Lower"} ${label} target`}
              onClick={() => onChange(clamp((target ?? 0) + step, 0, 100))}
              className="grid h-6 w-6 place-items-center rounded-full bg-muted text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {step > 0 ? <Plus className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
            </button>
          ))}
        </div>
      ) : gap !== null ? (
        <span
          className={cn(
            "tabular mt-1 grid h-5 min-w-8 place-items-center rounded-full px-1.5 text-[10px] font-semibold",
            off ? "bg-caution-fill/15 text-caution" : "bg-muted text-muted-foreground",
          )}
        >
          {off ? drift(gap) : <Check className="h-3 w-3" aria-label="On target" />}
        </span>
      ) : null}
    </li>
  );
}
