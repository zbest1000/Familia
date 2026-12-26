import { createHmac } from "node:crypto";

export const STEP_MS = 30_000;

const BASE32_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE32 = `${BASE32_LETTERS}234567`;

/**
 * What an authenticator app shows, written apart from the code under test.
 * `steps` is how many 30-second windows from now.
 */
export function appCode(secret: string, steps = 0): string {
  const bits = [...secret].map((c) => BASE32.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / STEP_MS) + steps));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) % 16;
  const number = mac.readUInt32BE(offset) % 2 ** 31;
  return String(number % 1_000_000).padStart(6, "0");
}
