"use client";

import * as React from "react";
import useSWR from "swr";
import { renewSession } from "@/lib/fetcher";

/** Whether the app has a PIN, as the gate found it when the page opened. */
export const LockContext = React.createContext(true);

/** Whether the app has a PIN right now, including one just set or removed in Settings. */
export function useAppLock() {
  const atOpen = React.useContext(LockContext);
  const { data } = useSWR<{ pinEnabled: boolean }>("/api/auth/config");
  return data?.pinEnabled ?? atOpen;
}

const RENEW_MS = 5 * 60 * 1000;

/**
 * Keeps an app without a PIN open while it is in use. Its pass lasts minutes, so
 * that setting a PIN shuts other browsers out soon after; this renews it, and
 * says so when the answer is no.
 */
export function useOpenPass(open: boolean, onShut: () => void) {
  const shut = React.useRef(onShut);
  shut.current = onShut;
  React.useEffect(() => {
    if (!open) return;
    let last = Date.now();
    const renew = async () => {
      if (document.hidden || Date.now() - last < RENEW_MS - 1000) return;
      last = Date.now();
      if (!(await renewSession()) && navigator.onLine) shut.current();
    };
    const timer = setInterval(renew, RENEW_MS);
    document.addEventListener("visibilitychange", renew);
    window.addEventListener("online", renew);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", renew);
      window.removeEventListener("online", renew);
    };
  }, [open]);
}
