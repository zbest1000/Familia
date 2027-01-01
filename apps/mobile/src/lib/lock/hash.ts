// The PIN as a slow hash. It keeps the PIN itself, which people use elsewhere too, from lying on the
// phone, and makes each guess cost something. With a million possible PINs it can't do more: the real
// protection is the secure store and the limit of 10 tries. See section 3.1 of
// docs/superpowers/specs/2027-01-01-app-lock-design.md.

import { scryptAsync } from "@noble/hashes/scrypt";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { getRandomBytes } from "expo-crypto";

/** `n` is what it cost. It is kept with the hash, so a later version can take a higher one. Both as hex. */
export type PinHash = { n: number; salt: string; hash: string };

export const LEAST_N = 1024;
const MOST_N = 16384;
/** What someone waits for at most, in milliseconds. */
const MOST_MS = 600;
const SALT_BYTES = 16;

/**
 * The hash runs on the thread that also draws, and doesn't let go of it. So what was pressed before
 * must be drawn first.
 */
const afterDrawing = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function slow(pin: string, salt: Uint8Array, n: number): Promise<Uint8Array> {
  await afterDrawing();
  const digits = Uint8Array.from(pin, (digit) => digit.charCodeAt(0));
  return scryptAsync(digits, salt, { N: n, r: 8, p: 1, dkLen: 32 });
}

/** Takes as long wherever they differ, so that the time tells nothing. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let differs = 0;
  // eslint-disable-next-line security/detect-object-injection -- a number below the length
  for (let at = 0; at < a.length; at++) differs |= (a[at] ?? 0) ^ (b[at] ?? 0);
  return differs === 0;
}

/** The highest cost that this phone can do in a moment. */
export async function tuneCost(time: () => number = () => performance.now()): Promise<number> {
  const salt = new Uint8Array(SALT_BYTES);
  let best = LEAST_N;
  for (let n = LEAST_N; n <= MOST_N; n *= 2) {
    const from = time();
    await slow("000000", salt, n);
    const ms = time() - from;
    if (ms <= MOST_MS) best = n;
    // The next one takes twice as long, so there is no need to wait for it.
    if (ms * 2 > MOST_MS) break;
  }
  return best;
}

export async function makeHash(pin: string, n: number): Promise<PinHash> {
  if (n < LEAST_N) throw new Error("too cheap");
  const salt = getRandomBytes(SALT_BYTES);
  return { n, salt: bytesToHex(salt), hash: bytesToHex(await slow(pin, salt, n)) };
}

export const isSamePin = async (pin: string, { n, salt, hash }: PinHash): Promise<boolean> =>
  sameBytes(await slow(pin, hexToBytes(salt), n), hexToBytes(hash));
