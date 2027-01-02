"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { LogOut, Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { forgetChat } from "@/lib/chat-memory";
import { cn } from "@/lib/utils";
import { useAppLock } from "@/components/auth/app-lock";
import { isNavActive, navItems } from "./nav-config";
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
        // Phones have no top bar: each page shows its own title, and the tab bar's
        // More sheet holds search, theme and the other pages. It stays mounted
        // (hidden) because the quick-add button inside owns the N shortcut and
        // the open-transaction event the tab bar's add button sends.
        "hidden h-[3.75rem] shrink-0 items-center gap-2 px-3",
        "md:shell-dark md:relative md:flex md:h-16 md:gap-4 md:border-0 md:bg-transparent md:pl-0 md:pr-3 md:backdrop-blur-none"
      )}
    >
      {/* Screen readers only: every page shows its own title. */}
      <h1 className="sr-only">{pageLabel(pathname)}</h1>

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
        <QuickAddButton />
        <ThemeToggle />
        <LogoutButton />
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

function LogoutButton() {
  // Without a PIN there is nothing to log out of.
  if (!useAppLock()) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Log out"
          className="md:bg-card md:shadow-card md:ring-1 md:ring-border md:hover:bg-card"
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            sessionStorage.removeItem("finarc_auth");
            forgetChat();
            window.location.reload();
          }}
        >
          <LogOut className="h-[18px] w-[18px]" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">Log out</TooltipContent>
    </Tooltip>
  );
}
