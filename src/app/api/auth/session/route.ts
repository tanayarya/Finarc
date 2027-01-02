import { NextRequest } from "next/server";
import { ok } from "@/lib/api";
import {
  AUTH_SESSION_COOKIE,
  authCookieOptions,
  createAuthSessionCookie,
  expiredAuthCookieOptions,
  verifyAuthSessionCookie,
} from "@/lib/auth-session";
import { isLocked } from "@/lib/services/app-lock";
import { getLockConfig } from "@/lib/services/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await verifyAuthSessionCookie(req.cookies.get(AUTH_SESSION_COOKIE)?.value);
  if (session && session.method !== "open") {
    return ok({ authenticated: true, method: session.method, expiresAt: session.exp });
  }

  // No PIN: everyone is let in, with a short pass that is renewed here while the app is open.
  // If the setting can't be read, stay locked.
  const locked = await isLocked().catch(() => true);
  if (!locked) {
    const res = ok({ authenticated: true, method: "open", expiresAt: null });
    res.cookies.set(AUTH_SESSION_COOKIE, await createAuthSessionCookie("open"), authCookieOptions(req, "open"));
    return res;
  }
  // The lock screen comes next, so what it needs goes along instead of taking another trip.
  const lock = await getLockConfig().catch(() => null);
  const res = ok({ authenticated: false, method: null, expiresAt: null, lock });
  // A PIN was set since this pass was given out.
  if (session) res.cookies.set(AUTH_SESSION_COOKIE, "", expiredAuthCookieOptions(req));
  return res;
}
