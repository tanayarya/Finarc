"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { isNavActive, mobileNavItems } from "./nav-config";
import { cn } from "@/lib/utils";

export function MobileBottomNav() {
  const pathname = usePathname();
  return (
    // Black in both themes, like the desktop shell; .shell-dark supplies its greys.
    <nav aria-label="Primary" className="shell-dark safe-area-float-bottom fixed inset-x-3 z-30 md:hidden">
      <ul className="mx-auto flex max-w-md items-stretch gap-1 rounded-full bg-shell p-1.5 shadow-float dark:ring-1 dark:ring-white/[0.07]">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(pathname, item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-[52px] flex-col items-center justify-center gap-1 rounded-full text-[10.5px] font-medium outline-none transition-colors active:scale-95 focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {active ? (
                  <motion.span
                    layoutId="mobile-tab-active"
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                    className="absolute inset-0 rounded-full bg-card ring-1 ring-border/70"
                  />
                ) : null}
                <Icon className={cn("relative h-5 w-5", active && "text-brand")} strokeWidth={active ? 2.2 : 1.9} />
                <span className="relative leading-none">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
