import {
  LayoutDashboard,
  Wallet,
  ArrowLeftRight,
  PieChart,
  ChartNoAxesCombined,
  FileBarChart,
  FolderLock,
  Settings,
  Repeat,
  type LucideIcon,
} from "lucide-react";

export type NavSection = "overview" | "money" | "plan" | "system";

export interface NavItem {
  href: string;
  label: string;
  /** Shorter label for the phone tab bar. */
  shortLabel?: string;
  icon: LucideIcon;
  /** Groups items under a heading in the expanded sidebar. */
  section?: NavSection;
}

export const navSectionLabels: Record<NavSection, string> = {
  overview: "Overview",
  money: "Money",
  plan: "Plan & grow",
  system: "System",
};

export const navItems: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, section: "overview" },
  { href: "/accounts", label: "Accounts", icon: Wallet, section: "money" },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight, section: "money" },
  { href: "/recurring", label: "Recurring", icon: Repeat, section: "money" },
  { href: "/budgets", label: "Budgets", icon: PieChart, section: "plan" },
  { href: "/investments", label: "Investments", icon: ChartNoAxesCombined, section: "plan" },
  { href: "/vault", label: "Vault", icon: FolderLock, section: "plan" },
  { href: "/reports", label: "Reports", icon: FileBarChart, section: "plan" },
  { href: "/settings", label: "Settings", icon: Settings, section: "system" },
];

// Phone tab bar: these sit either side of the add button; "More" holds the rest.
export const mobileNavItems: NavItem[] = [
  { ...navItems[0], shortLabel: "Home" }, // Dashboard
  navItems[1], // Accounts
  navItems[2], // Transactions
];

export const mobileMoreItems: NavItem[] = navItems.filter(
  (item) => !mobileNavItems.some((tab) => tab.href === item.href),
);

export function isNavActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}
