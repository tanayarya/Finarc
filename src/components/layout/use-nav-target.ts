"use client";

import * as React from "react";
import { usePathname } from "next/navigation";

/**
 * Where the menu should point. A click moves the highlight at once, even while
 * the new page is still loading; the address then confirms it. Until then the
 * old page dims (see `data-navigating` in globals.css), so a click never looks ignored.
 */
export function useNavTarget() {
  const pathname = usePathname();
  const [target, setTarget] = React.useState<string | null>(null);

  // Arrived, or went somewhere else instead.
  React.useEffect(() => setTarget(null), [pathname]);

  React.useEffect(() => {
    if (target === null) return;
    const root = document.documentElement;
    root.dataset.navigating = "";
    // If the page never comes, point back at the one still showing.
    const giveUp = setTimeout(() => setTarget(null), 15000);
    return () => {
      delete root.dataset.navigating;
      clearTimeout(giveUp);
    };
  }, [target]);

  const go = (event: React.MouseEvent, href: string) => {
    // Opening in a new tab or window leaves this page where it is.
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    // The page already open: back to its top, as phones do.
    if (href === pathname) document.getElementById("main-content")?.scrollTo({ top: 0, behavior: "smooth" });
    setTarget(href === pathname ? null : href);
  };

  return { current: target ?? pathname, go };
}
