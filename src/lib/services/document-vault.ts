import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
export const ACCEPTED_DOCUMENT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

export function validateVaultFile(file: File) {
  if (file.size === 0) throw new Error("Choose a file with content");
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Each document must be 4 MB or smaller");
  if (!ACCEPTED_DOCUMENT_TYPES.has(file.type)) {
    throw new Error("Upload a PDF, image, Word document, or text file");
  }
}

export function encryptVaultFile(data: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, vaultKey(), iv);
  const encryptedData = Buffer.concat([cipher.update(data), cipher.final()]);
  return { encryptedData, encryptionIv: iv, encryptionTag: cipher.getAuthTag(), checksum: checksum(data) };
}

export function decryptVaultFile(input: { encryptedData: Uint8Array; encryptionIv: Uint8Array; encryptionTag: Uint8Array }) {
  // Files saved before a dedicated secret was added were locked with one of the
  // fallbacks. The tag check fails for any wrong key, so trying each is safe.
  for (const secret of vaultSecrets()) {
    try {
      const decipher = createDecipheriv(ALGORITHM, vaultKey(secret), input.encryptionIv);
      decipher.setAuthTag(Buffer.from(input.encryptionTag));
      return Buffer.concat([decipher.update(input.encryptedData), decipher.final()]);
    } catch {
      // Not this key.
    }
  }
  throw new Error("This file was locked with a different vault key. Set FINARC_DOCUMENT_SECRET to the value used when it was added.");
}

export function vaultEncryptionKeyId(secret = vaultSecrets()[0]) {
  return createHash("sha256").update(`finarc:vault:key-id:${secret}`).digest("hex").slice(0, 16);
}

/** Whether this deployment holds the key a backup's files were locked with. */
export function canOpenVaultKey(keyId: string | undefined) {
  return vaultSecrets().some((secret) => vaultEncryptionKeyId(secret) === keyId);
}

function checksum(data: Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

function vaultKey(secret = vaultSecrets()[0]) {
  return createHash("sha256").update(`finarc:vault:v1:${secret}`).digest();
}

/** The first one set locks new files; the rest can still open older ones. */
function vaultSecrets() {
  return [
    process.env.FINARC_DOCUMENT_SECRET,
    process.env.FINARC_AUTH_SECRET,
    process.env.AUTH_SECRET,
    process.env.NEXTAUTH_SECRET,
    process.env.DATABASE_URL,
    process.env.POSTGRES_PRISMA_URL,
    "finarc-local-development-document-secret",
  ].filter((secret): secret is string => Boolean(secret));
}
