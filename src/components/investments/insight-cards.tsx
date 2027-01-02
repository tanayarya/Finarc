"use client";

import * as React from "react";
import { format } from "date-fns";
import { Flag, PlaneLanding } from "lucide-react";
import type { BenchmarkReport } from "@/lib/services/benchmark";
import { maturityPayout } from "@/lib/finance/maturity";
import { Amount, Masked, useMoney, usePrivacy } from "@/components/kit/money";
import { WidgetCard, WidgetHeader } from "@/components/kit/widget";
import { Swarm } from "@/components/charts/swarm";
import { LandingArcs, type Landing } from "@/components/charts/landing-arcs";
import { cn } from "@/lib/utils";
import { classColor } from "./class-style";
import type { HoldingItem } from "./investments-overview";

const points = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)} pts`;
const day = (key: string) =>
  new Date(`${key}T00:00:00.000Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

/* ── Against the index: the same money, put in on the same days ────────── */

export function BenchmarkCard({
  report,
  index = 0,
  className,
}: {
  report: BenchmarkReport;
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const [active, setActive] = React.useState<string | null>(null);
  const items = report.items;
  const mine = items.reduce((s, i) => s + i.value, 0);
  const theirs = items.reduce((s, i) => s + i.indexValue, 0);
  const gap = mine - theirs;
  const ahead = items.filter((i) => i.points > 0).length;
  const most = Math.max(mine, theirs, 1);
  const focus = items.find((i) => i.id === active);

  const swarm = React.useMemo(
    () => items.map((i) => ({ key: i.id, label: i.name, offset: i.points, size: i.value })),
    [items],
  );

  return (
    <WidgetCard index={index} label={`Against ${report.index}`} className={className}>
      <WidgetHeader
        icon={<Flag />}
        tint="sky"
        title={`Against ${report.index}`}
        subtitle="Had the same money gone into the index"
      />
      <div className="mt-5 grid gap-x-6 gap-y-4 @xl:grid-cols-2 @xl:items-end">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{gap >= 0 ? "You are ahead by" : "You are behind by"}</p>
          <Amount
            value={Math.abs(gap)}
            delay={0.2}
            className={cn(
              "mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]",
              gap >= 0 ? "text-positive" : "text-negative",
            )}
          />
          <p className="mt-0.5 text-xs text-muted-foreground">
            {ahead} of {items.length} holding{items.length === 1 ? "" : "s"} beat it
          </p>
        </div>
        <dl className="space-y-2">
          {[
            { label: "Yours", value: mine, color: "hsl(var(--brand))" },
            { label: report.index, value: theirs, color: "hsl(var(--muted-foreground))" },
          ].map((row) => (
            <div key={row.label}>
              <div className="flex justify-between gap-3 text-[11px]">
                <dt className="truncate text-muted-foreground">{row.label}</dt>
                <dd className="tabular font-semibold">
                  <Masked>{money.compact(row.value)}</Masked>
                </dd>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full" style={{ width: `${(row.value / most) * 100}%`, background: row.color }} />
              </div>
            </div>
          ))}
        </dl>
      </div>

      <div className="mt-4 min-h-[34px] text-xs text-muted-foreground" aria-hidden>
        {focus ? (
          <>
            <p className="truncate">
              <span className="font-medium text-foreground">{focus.name}</span>{" "}
              <span className={cn("font-semibold", focus.points >= 0 ? "text-positive" : "text-negative")}>
                {points(focus.points)}
              </span>
            </p>
            <p className="truncate">
              <Masked className="tabular font-medium text-foreground">{money.compact(focus.value)}</Masked> against{" "}
              <Masked className="tabular">{money.compact(focus.indexValue)}</Masked> in the index, since {day(focus.since)}
            </p>
          </>
        ) : (
          <>
            <p>Each bubble is a holding, sized by its value.</p>
            <p>Further from the line means further from the index.</p>
          </>
        )}
      </div>
      <div className="mt-2">
        <Swarm
          items={swarm}
          lineLabel={report.index}
          activeKey={active}
          onActiveChange={setActive}
          describe={(key) => {
            const i = items.find((it) => it.id === key);
            if (!i) return "";
            return `${i.name}: ${points(i.points)} against ${report.index}${
              hidden ? "" : `, worth ${money.format(i.value)} against ${money.format(i.indexValue)}`
            }`;
          }}
          delay={0.25}
          label={`Holdings ahead of and behind ${report.index}`}
        />
      </div>
      <p className="mt-auto pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Dividends are left out on both sides. Deposits, bonds and provident fund aren&apos;t compared.
        {report.skipped > 0
          ? ` ${report.skipped} holding${report.skipped === 1 ? " has" : "s have"} no price history to compare.`
          : ""}
      </p>
    </WidgetCard>
  );
}

/* ── Money coming back: deposits and bonds on their way to maturity ─────── */

/** Holdings with a last day still to come, soonest first, with what each one pays then. */
export function upcomingMaturities(holdings: HoldingItem[], now = Date.now()) {
  return holdings
    .flatMap((h) => {
      const payout = maturityPayout(h);
      const end = h.maturityDate ? new Date(h.maturityDate).getTime() : 0;
      return payout && end > now ? [{ holding: h, end, ...payout }] : [];
    })
    .sort((a, b) => a.end - b.end);
}

const ROWS = 4;

export function MaturityCard({
  holdings,
  index = 0,
  className,
}: {
  holdings: HoldingItem[];
  index?: number;
  className?: string;
}) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const [active, setActive] = React.useState<string | null>(null);
  const [now] = React.useState(() => Date.now());
  const rows = React.useMemo(() => upcomingMaturities(holdings, now), [holdings, now]);
  const landings = React.useMemo<Landing[]>(
    () =>
      rows.map((r) => ({
        key: r.holding.id,
        label: r.holding.name,
        start: new Date(r.holding.purchaseDate).getTime(),
        end: r.end,
        value: r.total,
        color: classColor(r.holding.assetClass),
      })),
    [rows],
  );
  if (rows.length === 0) return null;

  const total = rows.reduce((s, r) => s + r.total, 0);
  const interest = rows.reduce((s, r) => s + r.interest, 0);
  const recurring = rows.some((r) => r.holding.assetClass === "RECURRING_DEPOSIT");
  // The one being pointed at always has its row on show.
  const at = rows.findIndex((r) => r.holding.id === active);
  const visible = at >= ROWS ? [...rows.slice(0, ROWS - 1), rows[at]] : rows.slice(0, ROWS);

  return (
    <WidgetCard index={index} label="Money coming back" className={className}>
      <WidgetHeader
        icon={<PlaneLanding />}
        tint="violet"
        title="Money coming back"
        subtitle="Deposits and bonds, on the day they mature"
      />
      <div className="mt-5">
        <p className="text-xs text-muted-foreground">
          {rows.length === 1 ? "On" : "By"} {format(new Date(rows[rows.length - 1].end), "MMM yyyy")}
        </p>
        <Amount
          value={total}
          delay={0.2}
          className="mt-0.5 text-[30px] font-semibold leading-tight tracking-[-0.03em]"
        />
        {interest > 0 ? (
          <p className="mt-0.5 text-xs text-muted-foreground">
            <Masked className="tabular font-medium text-positive">{money.compact(interest)}</Masked> of it is interest
          </p>
        ) : null}
      </div>
      <div className="mt-3">
        <LandingArcs
          items={landings}
          now={now}
          activeKey={active}
          onActiveChange={setActive}
          describe={(key) => {
            const r = rows.find((it) => it.holding.id === key);
            return r
              ? `${r.holding.name}: ${hidden ? "amount hidden" : money.format(r.total)} on ${format(new Date(r.end), "MMMM d, yyyy")}`
              : "";
          }}
          delay={0.25}
          label="Deposits and bonds by maturity date"
        />
      </div>
      <ul className="-mx-2 mt-3" onPointerLeave={() => setActive(null)}>
        {visible.map((r) => (
          <li
            key={r.holding.id}
            onPointerEnter={(e) => e.pointerType === "mouse" && setActive(r.holding.id)}
            className={cn(
              "flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] transition-colors",
              active === r.holding.id && "bg-muted",
            )}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: classColor(r.holding.assetClass) }}
              aria-hidden
            />
            <span className="min-w-0 flex-1 truncate font-medium">{r.holding.name}</span>
            <span className="tabular shrink-0 text-[11px] text-muted-foreground">
              {format(new Date(r.end), "MMM d, yyyy")}
            </span>
            <Masked className="tabular min-w-20 shrink-0 whitespace-nowrap text-right font-semibold">{money.compact(r.total)}</Masked>
          </li>
        ))}
      </ul>
      {rows.length > ROWS ? (
        <p className="mt-1 text-[11px] text-muted-foreground">and {rows.length - ROWS} more after that</p>
      ) : null}
      {recurring ? (
        <p className="mt-auto pt-3 text-[11px] leading-relaxed text-muted-foreground">
          Recurring deposits count what you have paid in so far.
        </p>
      ) : null}
    </WidgetCard>
  );
}
