// The codes of authenticator apps: RFC 6238 with SHA-1, six digits and 30 seconds,
// the only settings that every app supports.

import { createHmac, timingSafeEqual } from "node:crypto";

export const TOTP_SECRET_BYTES = 20;
const STEP_MS = 30_000;
const DIGITS = 6;

/** The code for one 30-second window, counted from 1970. */
export function totpCode(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", secret).update(counter).digest();
  const offset = mac.readUInt8(mac.length - 1) & 0x0f;
  const number = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** DIGITS).padStart(DIGITS, "0");
}

/**
 * The window that a code is for, or null if it does not match. Clocks may differ
 * by one window. Windows up to `lastUsedStep` are refused, so no code works twice.
 *
 * Takes one code, or two in a row. For two, the answer is the second one's window.
 */
export function matchingStep(
  secret: Buffer,
  code: string,
  lastUsedStep: number | null,
): number | null {
  const now = Math.floor(Date.now() / STEP_MS);
  const codes = code.length / DIGITS;
  const matches = [now - 1, now, now + 1].filter((step) => {
    const first = step - codes + 1;
    if (first <= (lastUsedStep ?? -1)) return false;
    const expected = Array.from({ length: codes }, (_, i) => totpCode(secret, first + i)).join("");
    return timingSafeEqual(Buffer.from(expected), Buffer.from(code));
  });
  return matches.at(-1) ?? null;
}

/** RFC 4648: A to Z for 0 to 25, then 2 to 7. */
const base32Digit = (n: number) => (n < 26 ? String.fromCharCode(65 + n) : String(n - 24));

/** How a secret is written for people and apps. No padding: some apps refuse it. */
export function base32(bytes: Buffer): string {
  let text = "";
  let value = 0;
  let bits = 0;
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += base32Digit((value >> bits) & 31);
    }
  }
  return bits > 0 ? text + base32Digit((value << (5 - bits)) & 31) : text;
}

/** What the QR code says. */
export function totpUri(args: { secret: string; issuer: string; account: string }): string {
  const issuer = encodeURIComponent(args.issuer);
  const label = `${issuer}:${encodeURIComponent(args.account)}`;
  return `otpauth://totp/${label}?secret=${args.secret}&issuer=${issuer}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_MS / 1000}`;
}
