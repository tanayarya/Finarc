import {
  Banknote,
  CalendarClock,
  CandlestickChart,
  Coins,
  Gem,
  Landmark,
  Layers,
  LineChart,
  Shield,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** Asset-class colours, in step with the type colours on Home. */
export const CLASS_STYLE: Record<string, { color: string; Icon: LucideIcon }> = {
  STOCKS_INDIA: { color: "hsl(var(--viz-1))", Icon: CandlestickChart },
  STOCKS_US: { color: "hsl(var(--viz-7))", Icon: CandlestickChart },
  ETF: { color: "hsl(var(--viz-6))", Icon: Layers },
  MUTUAL_FUND: { color: "hsl(var(--viz-5))", Icon: LineChart },
  GOLD: { color: "hsl(45 93% 47%)", Icon: Gem },
  SILVER: { color: "hsl(210 10% 62%)", Icon: Coins },
  BOND: { color: "hsl(var(--viz-4))", Icon: Banknote },
  FIXED_DEPOSIT: { color: "hsl(var(--viz-2))", Icon: Landmark },
  RECURRING_DEPOSIT: { color: "hsl(var(--viz-2) / 0.6)", Icon: CalendarClock },
  PROVIDENT_FUND: { color: "hsl(var(--viz-3))", Icon: Shield },
};
export const CASH_STYLE = { color: "hsl(var(--viz-8))", Icon: Wallet };

export function classColor(cls: string) {
  return CLASS_STYLE[cls]?.color ?? "hsl(var(--muted-foreground))";
}
