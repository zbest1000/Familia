// Made-up keys and certificates in place of those of Google and Apple, new for each run. They
// are made with the openssl command, which our own code does not use.

import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const PASS_TYPE_ID = "pass.example.emergency";
export const TEAM_ID = "ABCDE12345";
export const ISSUER_ID = "3388000000012345678";
export const SERVICE_EMAIL = "wallet@test-project.iam.gserviceaccount.com";

type Options = { days?: number };

/** The settings of the API for both wallets, in base64 as the instructions say. */
export function walletEnv({ days = 30 }: Options = {}): Record<string, string> {
  const folder = mkdtempSync(join(tmpdir(), "familia-wallet-"));
  const openssl = (...args: string[]) =>
    execFileSync("openssl", args, { cwd: folder, stdio: "ignore" });
  const file = (name: string) => readFileSync(join(folder, name)).toString("base64");
  const newKey = ["-newkey", "rsa:2048", "-nodes"];
  try {
    const authority = ["-keyout", "ca.key", "-out", "ca.pem", "-days", "30"];
    openssl("req", "-x509", ...newKey, ...authority, "-subj", "/CN=Made-up authority/O=Test");
    const subject = `/UID=${PASS_TYPE_ID}/CN=Pass Type ID/OU=${TEAM_ID}/O=Test`;
    openssl("req", ...newKey, "-keyout", "pass.key", "-out", "pass.csr", "-subj", subject);
    const issuer = ["-CA", "ca.pem", "-CAkey", "ca.key", "-CAcreateserial"];
    openssl(
      ...["x509", "-req", "-in", "pass.csr", ...issuer],
      ...["-out", "pass.pem", "-days", String(days)],
    );
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const account = {
      type: "service_account",
      client_email: SERVICE_EMAIL,
      private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
    };
    return {
      GOOGLE_WALLET_ISSUER_ID: ISSUER_ID,
      GOOGLE_WALLET_SERVICE_ACCOUNT_KEY: Buffer.from(JSON.stringify(account)).toString("base64"),
      APPLE_WALLET_PASS_TYPE_ID: PASS_TYPE_ID,
      APPLE_WALLET_TEAM_ID: TEAM_ID,
      APPLE_WALLET_CERTIFICATE: file("pass.pem"),
      APPLE_WALLET_KEY: file("pass.key"),
      APPLE_WALLET_WWDR_CERTIFICATE: file("ca.pem"),
    };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** What is in a ZIP file whose files are not compressed, by the list at its end. */
export function unzip(zip: Buffer): Record<string, Buffer> {
  const end = zip.lastIndexOf("PK\x05\x06");
  const files: Record<string, Buffer> = {};
  let at = zip.readUInt32LE(end + 16);
  for (let left = zip.readUInt16LE(end + 10); left > 0; left -= 1) {
    const [size, nameLength] = [zip.readUInt32LE(at + 24), zip.readUInt16LE(at + 28)];
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    files[name] = zip.subarray(start, start + size);
    at += 46 + nameLength;
  }
  return files;
}
