"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";

/** How far below the screen the next page is asked for, so it is usually there before it is needed. */
const AHEAD = "900px";

/** The end of a list that goes on: brings the next page as it comes near. */
export function LoadMore({
  waiting,
  failed,
  onMore,
  onRetry,
}: {
  waiting: boolean;
  failed: boolean;
  onMore: () => void;
  onRetry: () => void;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || waiting) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && onMore(), {
      root: el.closest("main"),
      rootMargin: `0px 0px ${AHEAD} 0px`,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [waiting, onMore]);

  return (
    <div ref={ref} className="space-y-2 px-1 pt-4" aria-busy={waiting}>
      {failed ? (
        <div className="flex flex-col items-center gap-3 py-4 text-sm text-muted-foreground">
          <p>The next ones didn&apos;t load.</p>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : (
        [0, 1, 2].map((i) => <div key={i} className="shimmer h-14 rounded-2xl" />)
      )}
    </div>
  );
}
