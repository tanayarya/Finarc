import { NextRequest } from "next/server";
import { ok, fail, handleError } from "@/lib/api";
import { AUTH_SESSION_COOKIE, authCookieOptions, createAuthSessionCookie } from "@/lib/auth-session";
import { isLocked, refuseOpenPass, turnOffLock, turnOnLock } from "@/lib/services/app-lock";
import { verifyPin } from "@/lib/services/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Sets the first PIN, or changes it. Changing it needs the current one. */
export async function POST(req: NextRequest) {
  try {
    const refused = (await tooMany(req)) ?? (await refuseOpenPass(req));
    if (refused) return refused;

    const { currentPin, newPin } = await req.json();
    if (typeof newPin !== "string" || !/^\d{6}$/.test(newPin)) return fail("PIN must be exactly 6 digits", 400);
    if ((await isLocked()) && !(await verifyPin(currentPin))) return fail("Current PIN is incorrect", 401);
    await turnOnLock(newPin);

    // This browser stays in; the ones that got in without a PIN don't.
    const res = ok({ updated: true });
    res.cookies.set(AUTH_SESSION_COOKIE, await createAuthSessionCookie("pin"), authCookieOptions(req, "pin"));
    return res;
  } catch (e) {
    return handleError(e);
  }
}

/** Turns the PIN off. */
export async function DELETE(req: NextRequest) {
  try {
    const refused = (await tooMany(req)) ?? (await refuseOpenPass(req));
    if (refused) return refused;

    const { currentPin } = await req.json();
    if (!(await verifyPin(currentPin))) return fail("Current PIN is incorrect", 401);
    await turnOffLock();
    return ok({ updated: true });
  } catch (e) {
    return handleError(e);
  }
}

async function tooMany(req: NextRequest) {
  const limited = checkRateLimit(`auth:reset-pin:${getClientIp(req)}`, { limit: 8, windowMs: 10 * 60 * 1000 });
  return limited.ok ? null : fail("Too many attempts. Try again in a few minutes.", 429);
}
