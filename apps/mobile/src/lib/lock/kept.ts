// What the lock keeps on the phone, all of it in the secure store. Nothing else reads or writes these
// five keys. Each function here fails if the phone can't read or keep it now, such as while it is
// locked. What makes no sense counts as missing.

import * as SecureStore from "expo-secure-store";

import { onlyHere } from "../in-parts";

import { GRACES, USUAL_GRACE, type Grace } from "./away";
import { LEAST_N, type PinHash } from "./hash";
import { DIGITS } from "./pin";
import { MOST_TRIES, type Tries } from "./waits";

const PIN_KEY = "familia.lock.pin";
const TRIES_KEY = "familia.lock.tries";
const GRACE_KEY = "familia.lock.grace";
const QUICK_KEY = "familia.lock.quick";
/** Who has a PIN here. On an iPhone, tokens may come to a new one in a backup, and the PIN never does. */
const HAS_KEY = "familia.lock.has";

/** `owner`: whose it is. `quick`: the SHA-256 of the secret behind the quick way, if it is on. */
export type KeptPin = PinHash & { v: 1; owner: string; quick: string | null };

/** Null for what makes no sense, and then for each of its parts. */
function partsOf(json: string | null): { get: (key: string) => unknown } | null {
  try {
    const found: unknown = JSON.parse(json ?? "null");
    return typeof found === "object" && found !== null
      ? { get: (key) => Reflect.get(found, key) }
      : null;
  } catch {
    return null;
  }
}

const isHex = (text: unknown, length: number): text is string =>
  typeof text === "string" &&
  text.length === length &&
  [...text].every((digit) => `${DIGITS}abcdef`.includes(digit));

// ---- The PIN ----

function pinOf(json: string | null): KeptPin | null {
  const parts = partsOf(json);
  if (parts?.get("v") !== 1) return null;
  const [owner, n, salt, hash, quick] = ["owner", "n", "salt", "hash", "quick"].map(parts.get);
  const isCost = typeof n === "number" && n >= LEAST_N && Number.isInteger(Math.log2(n));
  if (typeof owner !== "string" || !isCost || !isHex(salt, 32) || !isHex(hash, 64)) return null;
  return { v: 1, owner, n, salt, hash, quick: isHex(quick, 64) ? quick : null };
}

export const readPin = async (): Promise<KeptPin | null> =>
  pinOf(await SecureStore.getItemAsync(PIN_KEY));
export const writePin = (pin: KeptPin): Promise<void> =>
  SecureStore.setItemAsync(PIN_KEY, JSON.stringify(pin), onlyHere());

export const readHas = (): Promise<string | null> => SecureStore.getItemAsync(HAS_KEY);
/** As the tokens are kept, so that it goes wherever they go. */
export const writeHas = (owner: string): Promise<void> => SecureStore.setItemAsync(HAS_KEY, owner);

// ---- Wrong tries ----

export const NO_TRIES: Tries = { count: 0, last: null };
/** Nobody gets more tries by breaking the count: one is left, after the longest wait. */
const BROKEN: Tries = { count: MOST_TRIES - 1, last: null };

function triesOf(json: string | null): Tries {
  if (json === null) return NO_TRIES;
  const parts = partsOf(json);
  const count = parts?.get("count");
  if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return BROKEN;
  const last = partsOf(JSON.stringify(parts?.get("last") ?? null));
  const [boot, ms] = [last?.get("boot"), last?.get("ms")];
  return typeof boot === "string" && typeof ms === "number"
    ? { count, last: { boot, ms } }
    : { count, last: null };
}

export const readTries = async (): Promise<Tries> =>
  triesOf(await SecureStore.getItemAsync(TRIES_KEY));
export const writeTries = (tries: Tries): Promise<void> =>
  SecureStore.setItemAsync(TRIES_KEY, JSON.stringify(tries), onlyHere());
export const removeTries = (): Promise<void> => SecureStore.deleteItemAsync(TRIES_KEY);

// ---- How long the app may be away ----

export async function readGrace(): Promise<Grace> {
  const kept = await SecureStore.getItemAsync(GRACE_KEY);
  if (kept === null) return USUAL_GRACE;
  // The strictest, if it makes no sense.
  return GRACES.find((grace) => String(grace) === kept) ?? 0;
}
export const writeGrace = (grace: Grace): Promise<void> =>
  SecureStore.setItemAsync(GRACE_KEY, String(grace), onlyHere());

// ---- The secret behind the quick way ----

/**
 * The phone gives it only after a face or a finger that was saved when it was written. It has a service
 * of its own: on Android, when its key has become invalid, the library removes all that is behind a
 * fingerprint under the same one. So each call names it, also the one that deletes.
 */
const behindQuick = (prompt?: string): SecureStore.SecureStoreOptions => ({
  requireAuthentication: true,
  keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
  keychainService: QUICK_KEY,
  ...(prompt && { authenticationPrompt: prompt }),
});

export const readQuickSecret = (prompt: string): Promise<string | null> =>
  SecureStore.getItemAsync(QUICK_KEY, behindQuick(prompt));
export const writeQuickSecret = (secret: string, prompt: string): Promise<void> =>
  SecureStore.setItemAsync(QUICK_KEY, secret, behindQuick(prompt));
export const removeQuickSecret = (): Promise<void> =>
  SecureStore.deleteItemAsync(QUICK_KEY, behindQuick());

// ---- All of it ----

/** Tries each of them, and fails if one may still be there. Who has a PIN here goes last. */
export async function removeAll(): Promise<void> {
  let isLeft = false;
  for (const remove of [
    removeQuickSecret,
    () => SecureStore.deleteItemAsync(GRACE_KEY),
    () => SecureStore.deleteItemAsync(PIN_KEY),
    removeTries,
    () => SecureStore.deleteItemAsync(HAS_KEY),
  ]) {
    await remove().catch(() => (isLeft = true));
  }
  if (isLeft) throw new Error("something of the lock is left");
}
