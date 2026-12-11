"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { useElementSize } from "@/components/kit/hooks";
import { cn } from "@/lib/utils";

export interface SankeyNode {
  key: string;
  label: string;
  color: string;
  /** 0 for the leftmost column. */
  column: number;
}

export interface SankeyLink {
  source: string;
  target: string;
  value: number;
}

interface LaidNode extends SankeyNode {
  value: number;
  x: number;
  y: number;
  h: number;
  inValue: number;
  outValue: number;
}

interface LaidLink extends SankeyLink {
  id: string;
  d: string;
  x0: number;
  x1: number;
  sourceColor: string;
  targetColor: string;
}

/**
 * Money flowing left to right through columns of nodes. Each node is as tall
 * as the money through it, and every ribbon keeps its own slice of the node it
 * leaves and the node it joins, so the widths always add up.
 *
 * Point at a node or a ribbon to follow it; the arrow keys walk the nodes when
 * the chart has focus. Labels sit beside the nodes as HTML so they stay crisp
 * and truncate cleanly.
 */
export function Sankey({
  nodes,
  links,
  minHeight = 320,
  nodeWidth = 10,
  gap = 10,
  minSlot = 30,
  activeKey,
  onActiveChange,
  formatValue,
  delay = 0,
  label,
}: {
  nodes: SankeyNode[];
  links: SankeyLink[];
  minHeight?: number;
  nodeWidth?: number;
  gap?: number;
  /** Room each node keeps for its two-line label, whatever its value. */
  minSlot?: number;
  activeKey: string | null;
  onActiveChange: (key: string | null) => void;
  formatValue: (value: number) => string;
  delay?: number;
  label: string;
}) {
  const reduce = useReducedMotion();
  const uid = React.useId().replace(/:/g, "");
  const [ref, size] = useElementSize<HTMLDivElement>();
  const [hoverLink, setHoverLink] = React.useState<string | null>(null);
  const width = size.width;

  const layout = React.useMemo(() => {
    const cols = Math.max(1, ...nodes.map((n) => n.column + 1));
    const valid = links.filter((l) => l.value > 0);
    const inSum = new Map<string, number>();
    const outSum = new Map<string, number>();
    for (const l of valid) {
      outSum.set(l.source, (outSum.get(l.source) ?? 0) + l.value);
      inSum.set(l.target, (inSum.get(l.target) ?? 0) + l.value);
    }
    const columns: SankeyNode[][] = Array.from({ length: cols }, () => []);
    for (const n of nodes) columns[n.column].push(n);
    const valueOf = (key: string) => Math.max(inSum.get(key) ?? 0, outSum.get(key) ?? 0);

    // One scale for every column, set by the column with the most money.
    const maxCount = Math.max(1, ...columns.map((c) => c.length));
    const total = Math.max(1, ...columns.map((c) => c.reduce((s, n) => s + valueOf(n.key), 0)));
    const k = Math.max(0.0001, (minHeight - gap * (maxCount - 1)) / total);

    // Narrow screens give the outer labels less room.
    const leftGutter = Math.round(Math.min(130, Math.max(72, width * 0.17)));
    const rightGutter = Math.round(Math.min(150, Math.max(84, width * 0.2)));
    const innerLeft = leftGutter;
    const innerRight = Math.max(innerLeft + 40, width - rightGutter - nodeWidth);
    const colX = (c: number) => (cols === 1 ? innerLeft : innerLeft + (c * (innerRight - innerLeft)) / (cols - 1));

    const slotted = columns.map((col) =>
      col.map((n) => {
        const value = valueOf(n.key);
        const h = Math.max(2, value * k);
        return { n, value, h, slot: Math.max(h, minSlot) };
      }),
    );
    const colHeights = slotted.map((col) => col.reduce((s, c) => s + c.slot, 0) + gap * Math.max(0, col.length - 1));
    const height = Math.ceil(Math.max(minHeight, ...colHeights));

    const laid = new Map<string, LaidNode>();
    slotted.forEach((col, c) => {
      let cursor = (height - colHeights[c]) / 2;
      for (const { n, value, h, slot } of col) {
        laid.set(n.key, {
          ...n,
          value,
          h,
          x: colX(c),
          y: cursor + (slot - h) / 2,
          inValue: inSum.get(n.key) ?? 0,
          outValue: outSum.get(n.key) ?? 0,
        });
        cursor += slot + gap;
      }
    });

    // Ribbons take their slice of each node in the order of the node they meet,
    // so they never cross where they attach.
    const outOffset = new Map<string, number>();
    const inOffset = new Map<string, number>();
    const ordered = valid
      .filter((l) => laid.has(l.source) && laid.has(l.target))
      .sort((a, b) => laid.get(a.target)!.y - laid.get(b.target)!.y || laid.get(a.source)!.y - laid.get(b.source)!.y);
    // Source-side order follows the targets; target-side order follows the sources.
    const bySource = [...ordered].sort((a, b) => laid.get(a.target)!.y - laid.get(b.target)!.y);
    const sourceStart = new Map<LaidLink["id"], number>();
    for (const l of bySource) {
      const s = laid.get(l.source)!;
      const off = outOffset.get(l.source) ?? 0;
      // Centre the outgoing bundle on the node when it carries less than the node.
      const spare = Math.max(0, s.h - s.outValue * k) / 2;
      sourceStart.set(`${l.source}>${l.target}`, s.y + spare + off);
      outOffset.set(l.source, off + l.value * k);
    }
    const byTarget = [...ordered].sort((a, b) => laid.get(a.source)!.y - laid.get(b.source)!.y);
    const laidLinks: LaidLink[] = [];
    for (const l of byTarget) {
      const s = laid.get(l.source)!;
      const t = laid.get(l.target)!;
      const id = `${l.source}>${l.target}`;
      const thick = Math.max(1, l.value * k);
      const off = inOffset.get(l.target) ?? 0;
      const spare = Math.max(0, t.h - t.inValue * k) / 2;
      const ty0 = t.y + spare + off;
      inOffset.set(l.target, off + l.value * k);
      const sy0 = sourceStart.get(id)!;
      const x0 = s.x + nodeWidth;
      const x1 = t.x;
      const xm = (x0 + x1) / 2;
      const d = `M${x0},${sy0} C${xm},${sy0} ${xm},${ty0} ${x1},${ty0} L${x1},${ty0 + thick} C${xm},${ty0 + thick} ${xm},${sy0 + thick} ${x0},${sy0 + thick} Z`;
      laidLinks.push({ ...l, id, d, x0, x1, sourceColor: s.color, targetColor: t.color });
    }

    return { height, laid, laidLinks, cols, leftGutter, rightGutter };
  }, [nodes, links, minHeight, gap, minSlot, nodeWidth, width]);

  const { height, laid, laidLinks, cols, leftGutter, rightGutter } = layout;
  const order = React.useMemo(
    () => [...laid.values()].sort((a, b) => a.column - b.column || a.y - b.y).map((n) => n.key),
    [laid],
  );

  const connected = (link: LaidLink) =>
    hoverLink != null
      ? hoverLink === link.id
      : activeKey != null
        ? link.source === activeKey || link.target === activeKey
        : true;
  const anyFocus = hoverLink != null || activeKey != null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!order.length) return;
    const i = activeKey ? order.indexOf(activeKey) : -1;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      onActiveChange(order[(i + 1) % order.length]);
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      onActiveChange(order[(i - 1 + order.length) % order.length]);
    } else if (e.key === "Escape") {
      onActiveChange(null);
    }
  };

  const describe = (key: string) => {
    const n = laid.get(key);
    if (!n) return "";
    const from = laidLinks
      .filter((l) => l.target === key)
      .map((l) => `${laid.get(l.source)?.label} ${formatValue(l.value)}`);
    const to = laidLinks
      .filter((l) => l.source === key)
      .map((l) => `${laid.get(l.target)?.label} ${formatValue(l.value)}`);
    return [
      `${n.label}: ${formatValue(n.value)}.`,
      from.length ? `From ${from.join(", ")}.` : "",
      to.length ? `To ${to.join(", ")}.` : "",
    ].join(" ");
  };

  return (
    <div
      ref={ref}
      className="relative w-full rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ height }}
      tabIndex={0}
      role="img"
      aria-label={`${label}. Use the arrow keys to step through each part of the flow.`}
      onKeyDown={onKeyDown}
      onPointerLeave={() => {
        onActiveChange(null);
        setHoverLink(null);
      }}
      onBlur={() => onActiveChange(null)}
    >
      {width > 0 ? (
        <>
          <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden>
            <defs>
              {laidLinks.map((l) => (
                <linearGradient
                  key={l.id}
                  id={`${uid}-${l.id.replace(/[^a-z0-9]/gi, "")}`}
                  gradientUnits="userSpaceOnUse"
                  x1={l.x0}
                  x2={l.x1}
                >
                  <stop offset="0%" stopColor={l.sourceColor} />
                  <stop offset="100%" stopColor={l.targetColor} />
                </linearGradient>
              ))}
              <clipPath id={`${uid}-reveal`}>
                <motion.rect
                  x={0}
                  y={-4}
                  height={height + 8}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: width + 8 }}
                  transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay }}
                />
              </clipPath>
            </defs>
            <g clipPath={`url(#${uid}-reveal)`}>
              {laidLinks.map((l) => {
                const on = connected(l);
                return (
                  <path
                    key={l.id}
                    d={l.d}
                    fill={`url(#${uid}-${l.id.replace(/[^a-z0-9]/gi, "")})`}
                    className="transition-[fill-opacity] duration-200"
                    fillOpacity={anyFocus ? (on ? 0.55 : 0.07) : 0.28}
                    onPointerEnter={() => setHoverLink(l.id)}
                    onPointerLeave={() => setHoverLink(null)}
                  >
                    <title>{`${laid.get(l.source)?.label} → ${laid.get(l.target)?.label}: ${formatValue(l.value)}`}</title>
                  </path>
                );
              })}
            </g>
            {[...laid.values()].map((n, i) => {
              const dim =
                activeKey != null &&
                activeKey !== n.key &&
                !laidLinks.some(
                  (l) =>
                    (l.source === activeKey && l.target === n.key) || (l.target === activeKey && l.source === n.key),
                );
              return (
                <motion.rect
                  key={n.key}
                  x={n.x}
                  y={n.y}
                  width={nodeWidth}
                  height={n.h}
                  rx={Math.min(3, nodeWidth / 2)}
                  fill={n.color}
                  style={{ transformBox: "fill-box", transformOrigin: "center" }}
                  className="cursor-pointer transition-opacity duration-200"
                  opacity={dim ? 0.35 : 1}
                  initial={reduce ? false : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{
                    type: "spring",
                    stiffness: 200,
                    damping: 26,
                    delay: delay + n.column * 0.12 + i * 0.01,
                  }}
                  onPointerEnter={() => onActiveChange(n.key)}
                />
              );
            })}
          </svg>

          {/* Labels: outer columns use the gutters, inner ones sit beside their node. */}
          {[...laid.values()].map((n) => {
            const first = n.column === 0 && cols > 1;
            const last = n.column === cols - 1;
            const dim =
              activeKey != null &&
              activeKey !== n.key &&
              !laidLinks.some(
                (l) => (l.source === activeKey && l.target === n.key) || (l.target === activeKey && l.source === n.key),
              );
            const style: React.CSSProperties = first
              ? { left: 0, width: leftGutter - 10, top: n.y + n.h / 2, textAlign: "right" }
              : last
                ? { left: n.x + nodeWidth + 8, width: rightGutter - 8, top: n.y + n.h / 2 }
                : {
                    left: n.x + nodeWidth + 6,
                    maxWidth: Math.max(60, (width - leftGutter - rightGutter) / Math.max(1, cols - 1) - 24),
                    top: n.y + n.h / 2,
                  };
            return (
              <div
                key={n.key}
                aria-hidden
                onPointerEnter={() => onActiveChange(n.key)}
                className={cn(
                  "absolute -translate-y-1/2 cursor-default leading-tight transition-opacity duration-200",
                  !first && !last && "rounded-md bg-card/85 px-1.5 py-0.5 backdrop-blur-sm",
                  dim && "opacity-40",
                )}
                style={style}
              >
                <p className={cn("truncate text-[12px] font-medium", activeKey === n.key && "text-foreground")}>
                  {n.label}
                </p>
                <p className="tabular truncate text-[11px] text-muted-foreground">{formatValue(n.value)}</p>
              </div>
            );
          })}
        </>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {activeKey ? describe(activeKey) : ""}
      </span>
    </div>
  );
}
