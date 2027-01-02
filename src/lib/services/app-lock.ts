import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { fail } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { hashPin, isHashed } from "@/lib/services/pin-hash";
import { AUTH_SESSION_COOKIE, verifyAuthSessionCookie } from "@/lib/auth-session";

/**
 * Whether the app asks for a PIN. A new install opens straight away; the owner
 * can add a PIN in Settings. The lock is on exactly when a PIN is stored, and
 * `appLock = "off"` records that being open was a choice, not an oversight.
 */

export const LEGACY_PIN = "123456";
const PIN = "pin";
const LOCK = "appLock";
/** Set by someone who had already moved past the default PIN. */
const OTHER_LOCKS = ["authTotpSecret", "authWebAuthnCredentials", "authPrimaryMethod"];

type Db = Prisma.TransactionClient;

export async function isLocked(): Promise<boolean> {
  const rows = await prisma.appSetting.findMany({ where: { key: { in: [PIN, LOCK, ...OTHER_LOCKS] } } });
  const has = (key: string) => rows.some((r) => r.key === key);
  if (has(PIN)) return true;
  if (rows.some((r) => r.key === LOCK && r.value === "off")) return false;

  // Installs from before the PIN was optional were locked with 123456 without
  // storing it. One that already holds data keeps that lock: an update must
  // never open somebody's finances to the internet.
  const used = OTHER_LOCKS.some(has) || (await prisma.account.count()) > 0 || (await prisma.transaction.count()) > 0;
  if (used) await write(prisma, PIN, await hashPin(LEGACY_PIN));
  else await write(prisma, LOCK, "off");
  return used;
}

/**
 * The stored PIN, as a hash. One saved by an older version, or brought in by an
 * old backup, is plain digits: it is replaced the first time anything reads it.
 */
export async function storedPin(): Promise<string | null> {
  const value = (await prisma.appSetting.findUnique({ where: { key: PIN } }))?.value;
  if (!value) return null;
  if (isHashed(value)) return value;
  const hash = await hashPin(value);
  // Only if it is still the same one: it may have been changed meanwhile.
  await prisma.appSetting.updateMany({ where: { key: PIN, value }, data: { value: hash } });
  return hash;
}

export async function turnOnLock(pin: string) {
  const hash = await hashPin(pin);
  await prisma.$transaction(async (tx) => {
    await write(tx, PIN, hash);
    await tx.appSetting.deleteMany({ where: { key: LOCK } });
  });
}

/** Opens the app again. The authenticator can't be the only way in once there is no lock, so that choice resets too. */
export async function turnOffLock() {
  await prisma.$transaction(async (tx) => {
    await write(tx, LOCK, "off");
    await tx.appSetting.deleteMany({ where: { key: { in: [PIN, "authPrimaryMethod"] } } });
  });
}

/**
 * Settles the lock after a backup has replaced every setting. A PIN in the
 * backup is used as before; without one, this install keeps the lock it had,
 * so a restore never opens a locked app or locks an open one with an old default.
 */
export async function keepLockAfterRestore(tx: Db, pinBefore: string | null) {
  const restored = await tx.appSetting.findUnique({ where: { key: PIN } });
  await tx.appSetting.deleteMany({ where: { key: LOCK } });
  if (restored) return;
  if (pinBefore) await write(tx, PIN, pinBefore);
  else await write(tx, LOCK, "off");
}

/**
 * For routes that change how the app is unlocked or hand over all its data. A
 * browser that got in while the app was open holds a short pass; once a PIN is
 * set that pass must not be enough here, even in its last minutes.
 */
export async function refuseOpenPass(req: NextRequest) {
  const session = await verifyAuthSessionCookie(req.cookies.get(AUTH_SESSION_COOKIE)?.value);
  if (session && (session.method !== "open" || !(await isLocked()))) return null;
  return fail("Unlock the app first", 401);
}

async function write(db: Db, key: string, value: string) {
  await db.appSetting.upsert({ where: { key }, update: { value }, create: { key, value } });
}
