import { afterEach, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canOpenVaultKey, decryptVaultFile, encryptVaultFile, vaultEncryptionKeyId } from "@/lib/services/document-vault";
import { crc32, createZip, uniquePath } from "@/lib/zip";

const NAMES = ["FINARC_DOCUMENT_SECRET", "FINARC_AUTH_SECRET", "AUTH_SECRET", "NEXTAUTH_SECRET", "DATABASE_URL", "POSTGRES_PRISMA_URL"];
let saved: Record<string, string | undefined>;

function setSecrets(values: Record<string, string>) {
  for (const name of NAMES) delete process.env[name];
  Object.assign(process.env, values);
}

describe("vault keys", () => {
  beforeEach(() => { saved = Object.fromEntries(NAMES.map((n) => [n, process.env[n]])); });
  afterEach(() => { setSecrets(Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== undefined)) as Record<string, string>); });

  test("files saved before a dedicated secret was added still open", () => {
    setSecrets({ DATABASE_URL: "test-db-value" });
    const file = encryptVaultFile(Buffer.from("fd receipt"));
    const oldId = vaultEncryptionKeyId();
    setSecrets({ DATABASE_URL: "test-db-value", FINARC_DOCUMENT_SECRET: "test-vault-value" });
    assert.equal(decryptVaultFile(file).toString(), "fd receipt");
    assert.equal(canOpenVaultKey(oldId), true);
    assert.notEqual(vaultEncryptionKeyId(), oldId);
  });

  test("a file locked with an unknown key is refused, not returned garbled", () => {
    setSecrets({ FINARC_DOCUMENT_SECRET: "one" });
    const file = encryptVaultFile(Buffer.from("secret"));
    const id = vaultEncryptionKeyId();
    setSecrets({ FINARC_DOCUMENT_SECRET: "two" });
    assert.throws(() => decryptVaultFile(file), /different vault key/);
    assert.equal(canOpenVaultKey(id), false);
    assert.equal(canOpenVaultKey(undefined), false);
  });
});

describe("vault ZIP", () => {
  test("checksum matches the standard test value", () => {
    assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  });

  test("files with the same name both survive", () => {
    const taken = new Set<string>();
    assert.equal(uniquePath("Tax/form.pdf", taken), "Tax/form.pdf");
    assert.equal(uniquePath("Tax/FORM.pdf", taken), "Tax/FORM (2).pdf");
    assert.equal(uniquePath("Tax/notes", taken), "Tax/notes");
    assert.equal(uniquePath("Tax/notes", taken), "Tax/notes (2)");
  });

  test("a real unzip program accepts it and reads the same bytes", () => {
    const dir = mkdtempSync(join(tmpdir(), "finarc-zip-"));
    const path = join(dir, "vault.zip");
    const data = new Uint8Array(5000).map((_, i) => (i * 7) % 256);
    writeFileSync(path, createZip([{ path: "FD receipt/HDFC.pdf", data }, { path: "Tax/note.txt", data: new Uint8Array() }]));
    execFileSync("unzip", ["-q", path, "-d", join(dir, "out")]);
    assert.deepEqual(new Uint8Array(readFileSync(join(dir, "out", "FD receipt", "HDFC.pdf"))), data);
  });
});
