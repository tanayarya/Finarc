"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { LogOut, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { isNavActive, navItems, navSectionLabels, type NavItem, type NavSection } from "./nav-config";

const SIDEBAR_KEY = "finarc_sidebar";
const SPRING = { type: "spring", stiffness: 520, damping: 40 } as const;
const MAIN_SECTIONS: NavSection[] = ["overview", "money", "plan"];

export function Sidebar() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  // Collapsed until the saved choice is read, so the server and first client
  // render agree; the width transition only switches on after that.
  const [collapsed, setCollapsed] = React.useState(true);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const saved = localStorage.getItem(SIDEBAR_KEY);
    if (saved !== null) setCollapsed(saved === "collapsed");
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  React.useEffect(() => {
    if (ready) localStorage.setItem(SIDEBAR_KEY, collapsed ? "collapsed" : "expanded");
  }, [collapsed, ready]);

  const settings = navItems.find((item) => item.section === "system");

  return (
    <aside
      data-collapsed={collapsed}
      className={cn(
        "shell-dark sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden md:flex",
        ready && !reduce && "transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        collapsed ? "w-[84px]" : "w-[252px]"
      )}
    >
      {/* Brand */}
      <div className="flex h-16 shrink-0 items-center px-5">
        <Link
          href="/"
          aria-label="Go to dashboard"
          className="relative flex h-10 items-center rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img
            src="/app-icon.png"
            alt=""
            className={cn(
              "h-10 w-10 shrink-0 rounded-[12px] shadow-card transition-[opacity,transform] duration-300",
              collapsed ? "opacity-100" : "pointer-events-none absolute scale-90 opacity-0"
            )}
          />
          <img
            src="/logo.svg"
            alt="Finarc"
            className={cn(
              "h-7 w-auto pl-1 transition-[opacity,transform] duration-300",
              collapsed ? "pointer-events-none absolute -translate-x-2 opacity-0" : "opacity-100"
            )}
          />
        </Link>
      </div>

      {/* Navigation */}
      <nav aria-label="Main" className="no-scrollbar flex-1 overflow-y-auto overflow-x-hidden px-5 pb-4 pt-1">
        {MAIN_SECTIONS.map((section, sectionIndex) => {
          const items = navItems.filter((item) => item.section === section);
          if (items.length === 0) return null;
          return (
            <div key={section} className={cn(sectionIndex > 0 && "mt-3")}>
              <div className="relative h-7">
                <p
                  className={cn(
                    "absolute inset-x-0 bottom-1.5 truncate px-3.5 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80 transition-opacity duration-200",
                    collapsed ? "opacity-0" : "opacity-100"
                  )}
                  aria-hidden={collapsed}
                >
                  {navSectionLabels[section]}
                </p>
                <span
                  aria-hidden
                  className={cn(
                    "absolute bottom-3 left-1/2 h-px w-5 -translate-x-1/2 bg-border transition-opacity duration-200",
                    collapsed && sectionIndex > 0 ? "opacity-100" : "opacity-0"
                  )}
                />
              </div>
              <ul className="space-y-1">
                {items.map((item) => (
                  <li key={item.href}>
                    <SidebarLink
                      item={item}
                      active={isNavActive(pathname, item.href)}
                      collapsed={collapsed}
                    />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Footer: settings, logout, collapse */}
      <div className="shrink-0 space-y-1 px-5 pb-5">
        {settings ? (
          <SidebarLink item={settings} active={isNavActive(pathname, settings.href)} collapsed={collapsed} />
        ) : null}
        <SidebarButton
          icon={LogOut}
          label="Logout"
          collapsed={collapsed}
          onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            sessionStorage.removeItem("finarc_auth");
            window.location.reload();
          }}
        />
        <SidebarButton
          icon={collapsed ? PanelLeftOpen : PanelLeftClose}
          label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          visibleLabel="Collapse"
          collapsed={collapsed}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        />
      </div>
    </aside>
  );
}

function SidebarLink({ item, active, collapsed }: { item: NavItem; active: boolean; collapsed: boolean }) {
  const Icon = item.icon;
  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex h-11 w-full items-center gap-3 rounded-full pl-[13px] pr-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        active ? "text-foreground" : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground"
      )}
    >
      {active ? (
        <motion.span
          layoutId="sidebar-active"
          transition={SPRING}
          className="absolute inset-0 rounded-full bg-card shadow-card ring-1 ring-border/70"
        />
      ) : null}
      <Icon
        className={cn(
          "relative h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110 group-active:scale-95",
          active && "text-brand"
        )}
      />
      <span
        className={cn(
          "relative truncate transition-opacity duration-200",
          collapsed ? "opacity-0" : "opacity-100"
        )}
      >
        {item.label}
      </span>
    </Link>
  );

  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {item.label}
      </TooltipContent>
    </Tooltip>
  );
}

function SidebarButton({
  icon: Icon,
  label,
  visibleLabel,
  collapsed,
  ...props
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  visibleLabel?: string;
  collapsed: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const button = (
    <button
      type="button"
      aria-label={label}
      className="group flex h-11 w-full items-center gap-3 rounded-full pl-[13px] pr-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.05] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      {...props}
    >
      <Icon className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-active:scale-90" />
      <span className={cn("truncate transition-opacity duration-200", collapsed ? "opacity-0" : "opacity-100")}>
        {visibleLabel ?? label}
      </span>
    </button>
  );

  if (!collapsed) return button;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right" sideOffset={10}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
