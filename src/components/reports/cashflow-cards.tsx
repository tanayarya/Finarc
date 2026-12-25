"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDownToLine, Footprints, Route, Workflow } from "lucide-react";
import { Masked, useMaskedCompact, useMoney } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { useElementSize } from "@/components/kit/hooks";
import { Sankey, type SankeyLink, type SankeyNode } from "@/components/charts/sankey";
import { Waterfall, type WaterfallStep } from "@/components/charts/waterfall";
import { StackBar } from "@/components/charts/stack-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import { BUCKET, percent, type CashflowData } from "./report-data";

type Bucket = "spent" | "debt" | "invested" | "kept";

/** The endpoint's hub names, mapped to the buckets used across the reports. */
const HUB_BUCKET: Record<string, Bucket> = {
  Expenses: "spent",
  "Debt payments": "debt",
  Investments: "invested",
  "Retained savings": "kept",
};
const BUCKET_ORDER: Bucket[] = ["spent", "debt", "invested", "kept"];
const OTHER_LABEL: Record<Bucket, string> = {
  spent: "Other spending",
  debt: "Other debt",
  invested: "Other investments",
  kept: "Kept",
};

interface Line {
  name: string;
  value: number;
}

export interface CashflowModel {
  income: number;
  sources: Line[];
  buckets: Record<Bucket, { total: number; lines: Line[] }>;
  outflow: number;
}

/** Reads the endpoint's node-and-link graph back into plain totals and lines. */
export function cashflowModel(data: CashflowData): CashflowModel {
  const nodes = data.nodes;
  const index = (name: string, type?: string) => nodes.findIndex((n) => n.name === name && (!type || n.type === type));
  const incomeHub = index("Income", "income");
  const hubs = new Map<number, Bucket>();
  nodes.forEach((n, i) => {
    const bucket = HUB_BUCKET[n.name];
    if (
      bucket &&
      (n.type === "hub" || n.type === "savings" || n.type === "debt" || n.type === "investment" || n.type === "expense")
    ) {
      // Only the first node with a hub name is the hub; leaves can share names.
      if (![...hubs.values()].includes(bucket)) hubs.set(i, bucket);
    }
  });

  const sources: Line[] = [];
  const buckets: CashflowModel["buckets"] = {
    spent: { total: data.summary.expenses, lines: [] },
    debt: { total: data.summary.debt, lines: [] },
    invested: { total: data.summary.investments, lines: [] },
    kept: { total: data.summary.retained, lines: [] },
  };
  for (const l of data.links) {
    if (l.target === incomeHub && l.source !== incomeHub)
      sources.push({ name: nodes[l.source]?.name ?? "Income", value: l.value });
    const bucket = hubs.get(l.source);
    if (bucket) buckets[bucket].lines.push({ name: nodes[l.target]?.name ?? "", value: l.value });
  }
  sources.sort((a, b) => b.value - a.value);
  for (const b of BUCKET_ORDER) buckets[b].lines.sort((a, c) => c.value - a.value);

  return {
    income: data.summary.income,
    sources,
    buckets,
    outflow: data.summary.expenses + data.summary.debt + data.summary.investments,
  };
}

/** Keeps the biggest lines and folds the rest into one, so columns stay readable. */
function capped(lines: Line[], keep: number, other: string): Line[] {
  if (lines.length <= keep + 1) return lines;
  const head = lines.slice(0, keep);
  const rest = lines.slice(keep).reduce((s, l) => s + l.value, 0);
  return [...head, { name: other, value: rest }];
}

/* ── The flow map ────────────────────────────────────────────────────────── */

export function FlowMapCard({
  cashflow,
  model,
  index = 0,
  className,
}: {
  cashflow?: CashflowData;
  model: CashflowModel | null;
  index?: number;
  className?: string;
}) {
  const compact = useMaskedCompact();
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [active, setActive] = React.useState<string | null>(null);
  // Narrow cards drop the line-item column; the breakdown card lists those.
  const detailed = size.width >= 640;

  const graph = React.useMemo(() => {
    if (!model) return null;
    const nodes: SankeyNode[] = [];
    const links: SankeyLink[] = [];
    const sources = capped(model.sources, detailed ? 5 : 3, "Other income");
    // A single source would only repeat the income column, so it names it instead.
    const showSources = sources.length > 1;
    if (showSources) {
      for (const s of sources) {
        nodes.push({ key: `src:${s.name}`, label: s.name, color: BUCKET.income.color, column: 0 });
        links.push({ source: `src:${s.name}`, target: "hub:income", value: s.value });
      }
    }
    const offset = showSources ? 1 : 0;
    const incomeLabel = sources.length === 1 ? sources[0].name : "Income";
    nodes.push({ key: "hub:income", label: incomeLabel, color: BUCKET.income.color, column: offset });
    for (const b of BUCKET_ORDER) {
      const bucket = model.buckets[b];
      if (bucket.total <= 0) continue;
      nodes.push({ key: `hub:${b}`, label: BUCKET[b].label, color: BUCKET[b].color, column: offset + 1 });
      links.push({ source: "hub:income", target: `hub:${b}`, value: bucket.total });
    }
    if (detailed) {
      for (const b of BUCKET_ORDER) {
        if (b === "kept") continue;
        const lines = capped(model.buckets[b].lines, b === "spent" ? 6 : 3, OTHER_LABEL[b]);
        for (const l of lines) {
          const key = `leaf:${b}:${l.name}`;
          nodes.push({ key, label: l.name, color: BUCKET[b].color, column: offset + 2 });
          links.push({ source: `hub:${b}`, target: key, value: l.value });
        }
      }
    }
    return { nodes, links };
  }, [model, detailed]);

  const empty = model != null && model.income <= 0 && model.outflow <= 0;

  return (
    <WidgetCard index={index} label="Flow of money" className={className}>
      <WidgetHeader
        icon={<Workflow />}
        tint="teal"
        title="Flow of money"
        subtitle={detailed ? "From each source of income to where it ended up" : "From income to where it ended up"}
      />
      <div ref={ref} className="mt-5">
        {!cashflow || !graph ? (
          <div className="shimmer h-[340px] rounded-2xl" />
        ) : empty ? (
          <EmptyState
            bare
            size="compact"
            art="chart"
            icon={<Workflow />}
            title="No money moved"
            description="Add income and expense transactions to see how money flows."
          />
        ) : (
          <Sankey
            key={detailed ? "wide" : "narrow"}
            nodes={graph.nodes}
            links={graph.links}
            minHeight={detailed ? 360 : 300}
            minSlot={detailed ? 30 : 34}
            activeKey={active}
            onActiveChange={setActive}
            formatValue={compact}
            delay={0.3 + index * 0.06}
            label={`Money flow for ${cashflow.range.label}`}
          />
        )}
      </div>
    </WidgetCard>
  );
}

/* ── Income to kept, step by step ────────────────────────────────────────── */

export function BridgeCard({
  model,
  index = 0,
  className,
}: {
  model: CashflowModel | null;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const left = model ? model.income - model.outflow : 0;

  const steps: WaterfallStep[] = model
    ? [
        {
          key: "income",
          label: "Income",
          value: model.income,
          total: true,
          color: BUCKET.income.color,
          caption: <Masked>{money.compact(model.income)}</Masked>,
        },
        ...(["spent", "debt", "invested"] as const)
          .filter((b) => model.buckets[b].total > 0)
          .map((b) => ({
            key: b,
            label: BUCKET[b].label,
            value: -model.buckets[b].total,
            color: BUCKET[b].color,
            caption: <Masked>{`−${money.compact(model.buckets[b].total)}`}</Masked>,
          })),
        {
          key: "left",
          label: left >= 0 ? "Kept" : "Short",
          value: left,
          total: true,
          color: left >= 0 ? BUCKET.kept.color : "hsl(var(--negative-fill))",
          caption: <Masked>{money.compact(left)}</Masked>,
        },
      ]
    : [];
  const focus = active ? steps.find((s) => s.key === active) : null;

  return (
    <WidgetCard index={index} label="Income to kept" className={className}>
      <WidgetHeader
        icon={<Footprints />}
        tint="positive"
        title="Income to kept"
        subtitle="What each outgoing took out of income"
      />
      <div className="mt-3 min-h-[20px] text-xs text-muted-foreground" aria-live="polite">
        {focus && model ? (
          <>
            <span className="font-medium text-foreground">{focus.label}</span> ·{" "}
            <Masked className="tabular font-semibold text-foreground">{money.format(Math.abs(focus.value))}</Masked>
            {model.income > 0 ? ` · ${percent(Math.abs(focus.value) / model.income)} of income` : ""}
          </>
        ) : model && model.income > 0 ? (
          <>
            You kept{" "}
            <span className="tabular font-medium text-foreground">{percent(Math.max(0, left) / model.income)}</span> of
            income after every outgoing.
          </>
        ) : (
          "No income recorded in this range"
        )}
      </div>
      <div className="mt-3 flex-1">
        {!model ? (
          <div className="shimmer h-[220px] rounded-2xl" />
        ) : model.income <= 0 && model.outflow <= 0 ? (
          <EmptyState bare size="compact" art="chart" icon={<Footprints />} title="Nothing to bridge yet" />
        ) : (
          <Waterfall
            steps={steps}
            height={220}
            baseline="zero"
            activeKey={active}
            onActiveChange={setActive}
            delay={0.3 + index * 0.06}
            label={`Income of ${money.format(model.income)} to ${money.format(left)} ${left >= 0 ? "kept" : "short"}`}
          />
        )}
      </div>
    </WidgetCard>
  );
}

/* ── Where income came from ──────────────────────────────────────────────── */

export function IncomeSourcesCard({
  model,
  index = 0,
  className,
}: {
  model: CashflowModel | null;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const [active, setActive] = React.useState<string | null>(null);
  const sources = model?.sources ?? [];
  const total = sources.reduce((s, l) => s + l.value, 0);
  const colors = [
    "hsl(var(--positive-fill))",
    "hsl(var(--viz-5))",
    "hsl(var(--viz-6))",
    "hsl(var(--viz-8))",
    "hsl(var(--viz-2))",
  ];
  const colorAt = (i: number) => colors[i % colors.length];
  const lead = sources[0];

  return (
    <WidgetCard index={index} label="Income sources" className={className}>
      <WidgetHeader
        icon={<ArrowDownToLine />}
        tint="positive"
        title="Income sources"
        subtitle="Where the money came from"
      />
      {!model ? (
        <div className="shimmer mt-5 h-[180px] rounded-2xl" />
      ) : sources.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<ArrowDownToLine />}
          title="No income in this range"
          description="Salary, interest and other income will be listed here."
          className="mt-4"
        />
      ) : (
        <>
          <StackBar
            className="mt-5"
            items={sources.map((s, i) => ({ key: s.name, label: s.name, value: s.value, color: colorAt(i) }))}
            activeKey={active}
            onActiveChange={setActive}
            height={12}
            delay={0.3 + index * 0.06}
            label="Income by source"
          />
          {lead && total > 0 ? (
            <p className="mt-3 text-xs text-muted-foreground">
              {sources.length === 1 ? (
                <>
                  All income came from <span className="font-medium text-foreground">{lead.name}</span>.
                </>
              ) : (
                <>
                  <span className="font-medium text-foreground">{lead.name}</span> brought in{" "}
                  <span className="tabular font-medium text-foreground">{percent(lead.value / total)}</span> of it.
                </>
              )}
            </p>
          ) : null}
          <ul className="-mx-2 mt-3 space-y-0.5" onPointerLeave={() => setActive(null)}>
            {sources.map((s, i) => (
              <li
                key={s.name}
                onPointerEnter={() => setActive(s.name)}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors",
                  active === s.name ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: colorAt(i) }} aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{s.name}</span>
                <Masked className="tabular text-[13px] font-semibold">{money.compact(s.value)}</Masked>
                <span className="tabular w-10 text-right text-[11px] text-muted-foreground">
                  {total > 0 ? percent(s.value / total) : "—"}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </WidgetCard>
  );
}

/* ── Every outgoing, line by line ────────────────────────────────────────── */

export function OutgoingsCard({
  model,
  index = 0,
  className,
}: {
  model: CashflowModel | null;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const reduce = useReducedMotion();
  const groups = (["spent", "debt", "invested"] as const).filter((b) => (model?.buckets[b].lines.length ?? 0) > 0);

  return (
    <WidgetCard index={index} label="Where it went" className={className}>
      <WidgetHeader icon={<Route />} tint="coral" title="Where it went" subtitle="Every outgoing, grouped by kind" />
      {!model ? (
        <div className="shimmer mt-5 h-[220px] rounded-2xl" />
      ) : groups.length === 0 ? (
        <EmptyState
          bare
          size="compact"
          art="list"
          icon={<Route />}
          title="No outgoings in this range"
          description="Spending, card payments and investments will be listed here."
          className="mt-4"
        />
      ) : (
        <div className="mt-5 grid gap-6 @2xl:grid-cols-2 @5xl:grid-cols-3">
          {groups.map((b) => {
            const bucket = model.buckets[b];
            const max = Math.max(1, ...bucket.lines.map((l) => l.value));
            return (
              <section key={b} aria-label={BUCKET[b].label} className="min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="flex items-center gap-2 text-[13px] font-semibold">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: BUCKET[b].color }} aria-hidden />
                    {BUCKET[b].label}
                  </h4>
                  <Masked className="tabular text-[13px] font-semibold">{money.compact(bucket.total)}</Masked>
                </div>
                <ul className="mt-2 space-y-2">
                  {bucket.lines.map((l, i) => (
                    <li key={l.name}>
                      <div className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="min-w-0 truncate">{l.name}</span>
                        <Masked className="tabular shrink-0 text-muted-foreground">{money.compact(l.value)}</Masked>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <motion.div
                          className="h-full rounded-full"
                          style={{ background: BUCKET[b].color }}
                          initial={reduce ? false : { width: 0 }}
                          animate={{ width: `${Math.max(2, (l.value / max) * 100)}%` }}
                          transition={{
                            type: "spring",
                            stiffness: 140,
                            damping: 24,
                            delay: 0.3 + Math.min(i, 10) * 0.03,
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </WidgetCard>
  );
}
