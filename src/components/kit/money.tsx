"use client";

import * as React from "react";
import NumberFlow, { type Format, type NumberFlowElement } from "@number-flow/react";
import { rollTicks } from "@/lib/haptics";
import { useReducedMotion } from "motion/react";
import { Eye, EyeOff } from "lucide-react";
import { useCurrency } from "@/components/currency-provider";
import { getCurrencyMeta } from "@/lib/currencies";
import { cn } from "@/lib/utils";
import { useIsomorphicLayoutEffect } from "./hooks";

/* ── Privacy: hide every amount on the page behind dots ─────────────────── */

const PRIVACY_KEY = "finarc:hide-amounts";
/** Tells the other providers on screen (page, sidebar, assistant) that one was toggled. */
const PRIVACY_EVENT = "finarc:hide-amounts-change";
const PrivacyContext = React.createContext<{ hidden: boolean; toggle: () => void }>({
  hidden: false,
  toggle: () => {},
});

export function PrivacyProvider({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    try {
      setHidden(window.localStorage.getItem(PRIVACY_KEY) === "1");
    } catch {
      // Storage can be unavailable (private mode); amounts stay visible.
    }
    const sync = (event: Event) => setHidden((event as CustomEvent<boolean>).detail);
    window.addEventListener(PRIVACY_EVENT, sync);
    return () => window.removeEventListener(PRIVACY_EVENT, sync);
  }, []);

  const toggle = React.useCallback(() => {
    const next = !hidden;
    try {
      window.localStorage.setItem(PRIVACY_KEY, next ? "1" : "0");
    } catch {
      // ignore
    }
    setHidden(next);
    window.dispatchEvent(new CustomEvent(PRIVACY_EVENT, { detail: next }));
  }, [hidden]);

  const value = React.useMemo(() => ({ hidden, toggle }), [hidden, toggle]);
  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy() {
  return React.useContext(PrivacyContext);
}

export function PrivacyToggle({ className }: { className?: string }) {
  const { hidden, toggle } = usePrivacy();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={hidden}
      aria-label={hidden ? "Show amounts" : "Hide amounts"}
      className={cn(
        "grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition-[color,background-color,transform] hover:bg-foreground/[0.06] hover:text-foreground active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      {hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  );
}

/** Short amounts for text a chart draws itself, blanked while amounts are hidden. */
export function useMaskedCompact() {
  const { hidden } = usePrivacy();
  const { compact } = useMoney();
  return React.useCallback((value: number) => (hidden ? "••" : compact(value)), [hidden, compact]);
}

/* ── Money formatting bound to the app currency ─────────────────────────── */

export function toNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

export function useMoney() {
  const { currency, formatCurrency, formatCompactCurrency } = useCurrency();
  return React.useMemo(() => {
    const meta = getCurrencyMeta(currency);
    return {
      currency: meta.code,
      locale: meta.locale,
      digits: meta.code === "JPY" ? 0 : 2,
      format: formatCurrency,
      compact: formatCompactCurrency,
    };
  }, [currency, formatCurrency, formatCompactCurrency]);
}

const ROLL = { duration: 750, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

/** Ratchet ticks while figures roll (Android only; one burst per page update). */
const onRollStart = () => rollTicks(ROLL.duration);

/** Nothing to see: further than this outside the window, or not displayed at all. */
const OFF_SCREEN = 120;
function isOffScreen(el: HTMLElement | null) {
  if (!el) return false;
  const box = el.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return true;
  return box.top > window.innerHeight + OFF_SCREEN || box.bottom < -OFF_SCREEN;
}

/**
 * Starts at 0 and settles on `value`, so figures roll up when a widget lands
 * and roll between values when the data changes. Rolling measures every digit,
 * so a figure that is off screen goes straight to its value instead.
 */
function useRolledValue(ref: React.RefObject<HTMLElement>, value: number, rollIn: boolean, delay: number) {
  const reduce = useReducedMotion();
  const [shown, setShown] = React.useState(rollIn && !reduce ? 0 : value);
  const [animated, setAnimated] = React.useState(true);
  useIsomorphicLayoutEffect(() => {
    if (!rollIn || reduce) {
      setShown(value);
      return;
    }
    if (isOffScreen(ref.current)) {
      setAnimated(false);
      setShown(value);
      // Ready to roll again at the next change, by when it may have been scrolled to.
      const timer = window.setTimeout(() => setAnimated(true), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setShown(value), delay * 1000);
    return () => window.clearTimeout(timer);
    // Only the first change waits for the entrance delay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return { shown, animated };
}

export interface AmountProps {
  value: unknown;
  className?: string;
  /**
   * `auto` (default) shows the full figure and switches to compact notation
   * (₹1.2Cr, $4.5M) only when the full figure would not fit its box. The
   * box is the element's own width, so give it a constrained parent.
   */
  notation?: "auto" | "standard" | "compact";
  signDisplay?: "auto" | "always" | "exceptZero" | "never";
  fractionDigits?: number;
  rollIn?: boolean;
  /** Seconds to wait before the first roll-in. */
  delay?: number;
  /** Format in this currency instead of the app currency. */
  currency?: string;
}

/** A currency figure with rolling digits that never overflows its box. */
export function Amount({
  value,
  className,
  notation = "auto",
  signDisplay = "auto",
  fractionDigits,
  rollIn = true,
  delay = 0,
  currency,
}: AmountProps) {
  const money = useMoney();
  const { hidden } = usePrivacy();
  const meta = currency ? getCurrencyMeta(currency) : null;
  const code = meta?.code ?? money.currency;
  const locale = meta?.locale ?? money.locale;
  const digits = fractionDigits ?? (code === "JPY" ? 0 : money.digits);
  const num = toNumber(value);

  const standard = React.useMemo<Format>(
    () => ({
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      signDisplay,
    }),
    [code, digits, signDisplay]
  );
  const compact = React.useMemo<Format>(
    () => ({ style: "currency", currency: code, notation: "compact", maximumFractionDigits: 1, signDisplay }),
    [code, signDisplay]
  );
  const fullText = React.useMemo(() => new Intl.NumberFormat(locale, standard).format(num), [locale, standard, num]);

  const boxRef = React.useRef<HTMLSpanElement>(null);
  const { shown, animated } = useRolledValue(boxRef, num, rollIn, delay);
  const measureRef = React.useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = React.useState(false);

  useIsomorphicLayoutEffect(() => {
    if (notation !== "auto") return;
    const box = boxRef.current;
    const measure = measureRef.current;
    if (!box || !measure) return;
    const check = () => setOverflow(measure.offsetWidth > box.clientWidth + 0.5);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(box);
    return () => observer.disconnect();
  }, [fullText, notation]);

  const useCompact = notation === "compact" || (notation === "auto" && overflow);

  return (
    <span
      ref={boxRef}
      title={hidden ? undefined : fullText}
      className={cn(
        "tabular relative whitespace-nowrap",
        notation === "auto" ? "block min-w-0 max-w-full overflow-hidden" : "inline-block",
        className
      )}
    >
      {notation === "auto" ? (
        <span ref={measureRef} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap">
          {fullText}
        </span>
      ) : null}
      {hidden ? (
        <span role="img" aria-label="Amount hidden" className="tracking-[0.12em]">
          ••••••
        </span>
      ) : (
        <NumberFlow
          value={shown}
          animated={animated}
          format={useCompact ? compact : standard}
          locales={locale}
          transformTiming={ROLL}
          spinTiming={ROLL}
          onAnimationsStart={onRollStart}
        />
      )}
    </span>
  );
}

/** A rolling number for counts and percentages (not currency). */
export function Num({
  value,
  format,
  className,
  rollIn = true,
  delay = 0,
  prefix,
  suffix,
}: {
  value: number;
  format?: Format;
  className?: string;
  rollIn?: boolean;
  delay?: number;
  prefix?: string;
  suffix?: string;
}) {
  const ref = React.useRef<NumberFlowElement>(null);
  const { shown, animated } = useRolledValue(ref, Number.isFinite(value) ? value : 0, rollIn, delay);
  return (
    <NumberFlow
      ref={ref}
      value={shown}
      animated={animated}
      format={format}
      prefix={prefix}
      suffix={suffix}
      locales="en-US"
      className={cn("tabular", className)}
      transformTiming={ROLL}
      spinTiming={ROLL}
      onAnimationsStart={onRollStart}
    />
  );
}

/** Static text that respects the privacy toggle (for per-account currencies). */
export function Masked({ children, className }: { children: React.ReactNode; className?: string }) {
  const { hidden } = usePrivacy();
  if (hidden) {
    return (
      <span role="img" aria-label="Amount hidden" className={cn("tracking-[0.12em]", className)}>
        ••••
      </span>
    );
  }
  return <span className={className}>{children}</span>;
}
