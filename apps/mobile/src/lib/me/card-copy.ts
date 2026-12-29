// The copy of the emergency card on this phone, which opens without a connection. It is the only
// thing about a person's health that the app keeps, and only after they asked for it here. It is
// in expo-secure-store like the tokens: encrypted, and never in a backup or on another phone.
//
// It goes with the session: lib/api.ts removes it when they sign out or the session ends.

import * as SecureStore from "expo-secure-store";

import type { EmergencyView } from "@familia/domain";

/** `owner`: whose it is, so that nobody else who signs in here sees it. */
export type CardCopy = { owner: string; card: EmergencyView };

/** How many parts there are. Written last and removed last: without it there is no copy. */
const COUNT_KEY = "familia.card";
const partKey = (at: number) => `${COUNT_KEY}.${at}`;
/** What every phone takes for one key. */
const PART = 1800;
/** A card with 100 records and 5 contacts is far smaller. */
const MOST_PARTS = 200;

const options = (): SecureStore.SecureStoreOptions => ({
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});

const LISTS = ["allergies", "medications", "conditions", "contacts"] as const;

function isCopy(value: unknown): value is CardCopy {
  if (typeof value !== "object" || value === null) return false;
  const { owner, card } = value as Partial<CardCopy>;
  if (typeof owner !== "string" || typeof card !== "object" || card === null) return false;
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
  const hasLists = LISTS.every((name) => Array.isArray(card[name]));
  return hasLists && !Number.isNaN(Date.parse(card.updatedAt));
}

let last: Promise<unknown> = Promise.resolve();
/** One after the other, so that a slow write never brings back a copy that was removed. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const done = last.then(run);
  last = done.catch(() => undefined);
  return done;
}

const countNow = async (): Promise<number> => {
  const count = Number(await SecureStore.getItemAsync(COUNT_KEY));
  return Number.isInteger(count) && count > 0 && count <= MOST_PARTS ? count : 0;
};

/** Letters of other alphabets as `\u…`, so that each part has as many bytes as characters. */
const asciiOf = (text: string): string =>
  Array.from({ length: text.length }, (_, at) => {
    const code = text.charCodeAt(at);
    return code < 128 ? text.charAt(at) : `\\u${code.toString(16).padStart(4, "0")}`;
  }).join("");

async function read(): Promise<CardCopy | null> {
  try {
    const count = await countNow();
    const parts: string[] = [];
    for (let at = 0; at < count; at++) {
      parts.push((await SecureStore.getItemAsync(partKey(at))) ?? "");
    }
    const copy: unknown = JSON.parse(parts.join("") || "null");
    return isCopy(copy) ? copy : null;
  } catch {
    return null;
  }
}

async function write(copy: CardCopy, isWanted: () => boolean): Promise<void> {
  // Someone else may be here by now, with a copy of their own.
  if (!isWanted()) throw new Error("not wanted any more");
  const text = asciiOf(JSON.stringify(copy));
  const parts = Array.from({ length: Math.ceil(text.length / PART) }, (_, at) =>
    text.slice(at * PART, (at + 1) * PART),
  );
  try {
    if (parts.length > MOST_PARTS) throw new Error("too large");
    // With the higher count at once: then every part can be found again, also if this stops.
    const most = Math.max(parts.length, await countNow());
    await SecureStore.setItemAsync(COUNT_KEY, String(most), options());
    for (const [at, part] of parts.entries()) {
      await SecureStore.setItemAsync(partKey(at), part, options());
    }
    for (let at = parts.length; at < most; at++) await SecureStore.deleteItemAsync(partKey(at));
    await SecureStore.setItemAsync(COUNT_KEY, String(parts.length), options());
    if (!isWanted()) throw new Error("not wanted any more");
  } catch (err) {
    // Half of it would be no card, and the one from before is out of date.
    await remove().catch(() => undefined);
    throw err;
  }
}

/** Null if there is none, or none that this version can read. */
export const readCardCopy = (): Promise<CardCopy | null> => inTurn(read);

/** `isWanted` is asked at the end: someone may have signed out meanwhile. Fails if it can't. */
export const writeCardCopy = (copy: CardCopy, isWanted: () => boolean): Promise<void> =>
  inTurn(() => write(copy, isWanted));

/**
 * Puts a newer card in place of the copy, only if there is one, and gives what is there now. All
 * in one turn, so that it never brings back a copy that was removed meanwhile. A copy of someone
 * else goes, and so does theirs if they have no card any more.
 */
export function replaceCardCopy(
  owner: string,
  card: EmergencyView | null,
  isWanted: () => boolean,
): Promise<CardCopy | null> {
  return inTurn(async () => {
    if (!isWanted()) throw new Error("not wanted any more");
    const before = await read();
    if (!before) return null;
    if (before.owner !== owner || !card) {
      await remove();
      return null;
    }
    const copy = { owner, card };
    if (JSON.stringify(card) !== JSON.stringify(before.card)) await write(copy, isWanted);
    return copy;
  });
}

async function remove(): Promise<void> {
  // Not `countNow`: a number that makes no sense must not leave parts behind.
  if ((await SecureStore.getItemAsync(COUNT_KEY)) === null) return;
  const count = (await countNow()) || MOST_PARTS;
  for (let at = 0; at < count; at++) await SecureStore.deleteItemAsync(partKey(at));
  await SecureStore.deleteItemAsync(COUNT_KEY);
}

/** Fails if some of it may still be there. */
export const removeCardCopy = (): Promise<void> => inTurn(remove);
