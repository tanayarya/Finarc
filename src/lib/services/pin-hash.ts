import { randomBytes, scrypt, timingSafeEqual } from "crypto";

/**
 * The PIN is kept as a slow, salted hash, so a copy of the database or a backup
 * doesn't show it. Six digits can still be found by trying them all, which this
 * makes take hours rather than nothing; it is not a reason to share a backup.
 */
const COST = { N: 32_768, r: 8, p: 1 };
const LENGTH = 32;
const PREFIX = "scrypt";

function derive(pin: string, salt: Buffer, { N, r, p }: typeof COST): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(pin, salt, LENGTH, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key))),
  );
}

export const isHashed = (stored: string) => stored.startsWith(`${PREFIX}$`);

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const key = await derive(pin, salt, COST);
  return [PREFIX, COST.N, COST.r, COST.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

/** Whether `pin` is the one behind `stored`, which older versions kept as plain digits. */
export async function matchesPin(pin: string, stored: string) {
  if (!isHashed(stored)) return equal(Buffer.from(pin), Buffer.from(stored));
  const [, N, r, p, salt, key] = stored.split("$");
  const cost = { N: Number(N), r: Number(r), p: Number(p) };
  if (!salt || !key || !Object.values(cost).every((n) => Number.isInteger(n) && n > 0) || cost.N > 1 << 20) return false;
  return equal(await derive(pin, Buffer.from(salt, "base64url"), cost), Buffer.from(key, "base64url"));
}

function equal(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}
