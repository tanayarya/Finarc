"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { useTheme } from "next-themes";
import * as SheetPrimitive from "@radix-ui/react-dialog";
import { ChevronRight, Grid2x2, LogOut, Monitor, Moon, Plus, Search, Sun } from "lucide-react";
import { isNavActive, mobileMoreItems, mobileNavItems, type NavItem } from "./nav-config";
import { useNavTarget } from "./use-nav-target";
import { OPEN_COMMAND_PALETTE_EVENT, OPEN_TRANSACTION_EVENT } from "@/lib/app-events";
import { forgetChat } from "@/lib/chat-memory";
import { cn } from "@/lib/utils";
import { useAppLock } from "@/components/auth/app-lock";
import { haptic } from "@/lib/haptics";

/**
 * Phone navigation: a tab bar pinned just above the Home indicator, with the
 * add button in the middle and "More" for every other page, search, theme and
 * lock. Phones have no top bar, so everything the top bar offered lives here.
 */
export function MobileBottomNav() {
  const pathname = usePathname();
  const { current, go } = useNavTarget();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const onMorePage = mobileMoreItems.some((item) => isNavActive(current, item.href));

  // Close the sheet once navigation lands on a new page.
  React.useEffect(() => setMoreOpen(false), [pathname]);

  const [left, right] = [mobileNavItems.slice(0, 2), mobileNavItems.slice(2)];

  return (
    <>
      {/* Black in both themes, like the desktop shell; .shell-dark supplies its greys. */}
      <nav aria-label="Primary" className="shell-dark safe-area-float-bottom fixed inset-x-3 z-30 md:hidden">
        <ul className="mx-auto flex h-[var(--tabbar-height)] max-w-md items-stretch gap-0.5 rounded-full bg-shell p-1.5 shadow-float dark:ring-1 dark:ring-white/[0.07]">
          {left.map((item) => (
            <TabLink key={item.href} item={item} active={isNavActive(current, item.href)} onGo={go} />
          ))}
          <li className="flex flex-1 items-center justify-center">
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                window.dispatchEvent(new Event(OPEN_TRANSACTION_EVENT));
              }}
              aria-label="Add transaction"
              className="group grid h-[46px] w-[46px] place-items-center rounded-full bg-primary text-primary-foreground shadow-float outline-none transition-transform active:scale-90 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-6 w-6 transition-transform duration-300 group-active:rotate-90" strokeWidth={2.2} />
            </button>
          </li>
          {right.map((item) => (
            <TabLink key={item.href} item={item} active={isNavActive(current, item.href)} onGo={go} />
          ))}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => {
                haptic("selection");
                setMoreOpen(true);
              }}
              aria-haspopup="dialog"
              aria-expanded={moreOpen}
              aria-current={onMorePage ? "page" : undefined}
              className={tabClass(onMorePage)}
            >
              {onMorePage ? <ActivePill /> : null}
              <Grid2x2 className={cn("relative h-5 w-5", onMorePage && "text-brand")} strokeWidth={onMorePage ? 2.2 : 1.9} />
              <span className="relative leading-none">More</span>
            </button>
          </li>
        </ul>
      </nav>

      <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} pathname={pathname} />
    </>
  );
}

function tabClass(active: boolean) {
  return cn(
    "relative flex h-full w-full flex-col items-center justify-center gap-1 rounded-full text-[10.5px] font-medium outline-none transition-colors active:scale-95 focus-visible:ring-2 focus-visible:ring-ring",
    active ? "text-foreground" : "text-muted-foreground",
  );
}

function ActivePill() {
  return (
    <motion.span
      layoutId="mobile-tab-active"
      transition={{ type: "spring", stiffness: 500, damping: 38 }}
      className="absolute inset-0 rounded-full bg-card ring-1 ring-border/70"
    />
  );
}

function TabLink({
  item,
  active,
  onGo,
}: {
  item: NavItem;
  active: boolean;
  onGo: (event: React.MouseEvent, href: string) => void;
}) {
  const Icon = item.icon;
  return (
    <li className="flex-1">
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        onClick={(e) => {
          haptic("selection");
          onGo(e, item.href);
        }}
        className={tabClass(active)}
      >
        {active ? <ActivePill /> : null}
        <Icon className={cn("relative h-5 w-5", active && "text-brand")} strokeWidth={active ? 2.2 : 1.9} />
        <span className="relative leading-none">{item.shortLabel ?? item.label}</span>
      </Link>
    </li>
  );
}

/* ── More ─────────────────────────────────────────────────────────────── */

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "Auto", Icon: Monitor },
] as const;

function MoreSheet({
  open,
  onOpenChange,
  pathname,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const openSearch = () => {
    onOpenChange(false);
    // Let the sheet close (and hand focus back) before the palette takes it.
    window.setTimeout(() => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT)), 160);
  };

  const locked = useAppLock();
  const lock = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    sessionStorage.removeItem("finarc_auth");
    forgetChat();
    window.location.reload();
  };

  return (
    <SheetPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <SheetPrimitive.Portal>
        <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 md:hidden" />
        <SheetPrimitive.Content
          aria-describedby={undefined}
          className="safe-area-sheet-bottom fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-[28px] bg-canvas px-4 pt-2 shadow-float outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom data-[state=closed]:duration-200 data-[state=open]:duration-300 md:hidden"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-foreground/15" aria-hidden />
          <SheetPrimitive.Title className="sr-only">More</SheetPrimitive.Title>

          <button
            type="button"
            onClick={openSearch}
            className="flex h-11 w-full items-center gap-2.5 rounded-full bg-card px-4 text-sm text-muted-foreground ring-1 ring-border outline-none transition-transform active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Search className="h-4 w-4 shrink-0" />
            Search pages or actions
          </button>

          <nav aria-label="More pages" className="mt-4">
            <ul className="grid grid-cols-3 gap-2">
              {mobileMoreItems.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        // Same page: the path doesn't change, so close it here.
                        if (active) onOpenChange(false);
                      }}
                      className={cn(
                        "flex h-[84px] flex-col items-center justify-center gap-2 rounded-2xl text-xs font-medium outline-none ring-1 transition-[transform,background-color] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "bg-card text-foreground ring-foreground/20" : "bg-card/60 text-muted-foreground ring-border",
                      )}
                    >
                      <span
                        className={cn(
                          "grid h-9 w-9 place-items-center rounded-full",
                          active ? "bg-brand/15 text-brand" : "bg-foreground/[0.06] text-foreground",
                        )}
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className={cn(active && "text-foreground")}>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="mt-4 overflow-hidden rounded-2xl bg-card ring-1 ring-border">
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-medium">Appearance</span>
              <div role="radiogroup" aria-label="Theme" className="flex rounded-full bg-muted p-0.5">
                {THEMES.map(({ value, label, Icon }) => {
                  const active = mounted && theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTheme(value)}
                      className={cn(
                        "flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                        active ? "bg-card text-foreground shadow-card ring-1 ring-border" : "text-muted-foreground",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            {locked ? (
            <button
              type="button"
              onClick={lock}
              className="flex h-12 w-full items-center gap-3 border-t border-border px-4 text-sm font-medium text-destructive outline-none active:bg-muted focus-visible:bg-muted"
            >
              <LogOut className="h-4 w-4" />
              Log out
              <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground" />
            </button>
            ) : null}
          </div>
        </SheetPrimitive.Content>
      </SheetPrimitive.Portal>
    </SheetPrimitive.Root>
  );
}
