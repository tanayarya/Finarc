/**
 * Runs `load` once the browser has nothing better to do, to fetch code for
 * something likely to be opened soon. Returns a function that cancels it. A
 * failed load is ignored here: opening the thing itself tries again.
 */
export function whenIdle(load: () => Promise<unknown>) {
  const run = () => void load().catch(() => {});
  // Safari has no requestIdleCallback.
  if (typeof window.requestIdleCallback !== "function") {
    const timer = window.setTimeout(run, 1500);
    return () => window.clearTimeout(timer);
  }
  const id = window.requestIdleCallback(run, { timeout: 4000 });
  return () => window.cancelIdleCallback(id);
}
