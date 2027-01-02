import { NextRequest } from "next/server";
import { ok, handleError } from "@/lib/api";
import { AUTH_SESSION_COOKIE, verifyAuthSessionCookie } from "@/lib/auth-session";
import { getAuthConfig, getLockConfig } from "@/lib/services/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const session = await verifyAuthSessionCookie(req.cookies.get(AUTH_SESSION_COOKIE)?.value);
    const lock = await getLockConfig();
    if (session && (session.method !== "open" || !lock.pinEnabled)) return ok(await getAuthConfig());
    return ok({ ...lock, webAuthnCredentials: [] });
  } catch (e) {
    return handleError(e);
  }
}
