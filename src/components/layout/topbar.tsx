"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Menu, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { isNavActive, navItems, navSectionLabels, type NavSection } from "./nav-config";
import { QuickAddButton } from "@/components/transactions/quick-add-button";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/app-events";

function pageLabel(path: string) {
  const item = navItems.find((n) => isNavActive(path, n.href));
  return item?.label ?? "Finarc";
}

function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}

export function TopBar() {
  const pathname = usePathname();
  const [shortcut, setShortcut] = React.useState("⌘K");

  React.useEffect(() => {
    const isMac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
    if (!isMac) setShortcut("Ctrl K");
  }, []);

  return (
    <header
      className={cn(
        "safe-area-top sticky top-0 z-30 flex h-[3.75rem] shrink-0 items-center gap-2 border-b border-border/60 bg-background/80 px-3 backdrop-blur-xl",
        "md:shell-dark md:static md:h-16 md:gap-4 md:border-0 md:bg-transparent md:pl-1 md:pr-3 md:backdrop-blur-none"
      )}
    >
      <MobileNavSheet pathname={pathname} />

      <h1 className="min-w-0 truncate text-[17px] font-semibold tracking-tight md:w-40 md:text-lg">
        {pageLabel(pathname)}
      </h1>

      <button
        type="button"
        onClick={openCommandPalette}
        className="group hidden h-10 w-full max-w-[440px] items-center gap-2.5 rounded-full bg-card px-4 text-sm text-muted-foreground shadow-card ring-1 ring-border transition-[box-shadow,transform] hover:text-foreground hover:ring-border active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:flex"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="truncate">Search pages or actions…</span>
        <kbd className="ml-auto shrink-0 rounded-md border bg-muted px-1.5 py-0.5 font-sans text-[11px] font-medium text-muted-foreground">
          {shortcut}
        </kbd>
      </button>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Search pages or actions"
          onClick={openCommandPalette}
        >
          <Search className="h-[18px] w-[18px]" />
        </Button>
        {/* Stays mounted on phones too: it owns the N shortcut and the open-transaction event. */}
        <div className="hidden sm:block">
          <QuickAddButton />
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      className="relative overflow-hidden md:bg-card md:shadow-card md:ring-1 md:ring-border md:hover:bg-card"
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={dark ? "sun" : "moon"}
          initial={{ y: 14, rotate: -60, opacity: 0 }}
          animate={{ y: 0, rotate: 0, opacity: 1 }}
          exit={{ y: -14, rotate: 60, opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 26 }}
          className="grid place-items-center"
        >
          {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

const SHEET_SECTIONS: NavSection[] = ["overview", "money", "plan", "system"];

function MobileNavSheet({ pathname }: { pathname: string }) {
  const [open, setOpen] = React.useState(false);

  // Close the sheet once navigation lands on a new page.
  React.useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="-ml-1 shrink-0 md:hidden">
          <Menu className="h-5 w-5" />
          <span className="sr-only">Open navigation</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-[84%] max-w-[320px] border-r-0 bg-canvas p-0">
        <SheetHeader className="px-5 pb-2 pt-[calc(1.25rem+env(safe-area-inset-top))]">
          <SheetTitle className="flex items-center gap-2">
            <img src="/logo.svg" alt="Finarc" className="h-7 w-auto" />
          </SheetTitle>
        </SheetHeader>
        <nav aria-label="Main" className="space-y-4 px-3 pb-8">
          {SHEET_SECTIONS.map((section) => {
            const items = navItems.filter((item) => item.section === section);
            if (items.length === 0) return null;
            return (
              <div key={section}>
                <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">
                  {navSectionLabels[section]}
                </p>
                <ul className="space-y-1">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = isNavActive(pathname, item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex h-11 items-center gap-3 rounded-full px-3.5 text-sm font-medium transition-colors",
                            active
                              ? "bg-card text-foreground shadow-card ring-1 ring-border"
                              : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
                          )}
                        >
                          <Icon className={cn("h-[18px] w-[18px]", active && "text-brand")} />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
