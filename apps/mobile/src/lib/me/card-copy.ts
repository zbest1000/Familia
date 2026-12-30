// The copy of the emergency card on this phone, which opens without a connection. It is only here
// after they asked for it. Besides it, the app keeps only what they turned on for their widgets
// (lib/glance) about their health. It is in expo-secure-store like the tokens: encrypted, and never
// in a backup or on another phone.
//
// It goes with the session: lib/api.ts removes it when they sign out or the session ends.

import { inParts, oneByOne } from "../in-parts";

import type { EmergencyView } from "@familia/domain";

/** `owner`: whose it is, so that nobody else who signs in here sees it. */
export type CardCopy = { owner: string; card: EmergencyView };

const parts = inParts("familia.card");

const LISTS = ["allergies", "medications", "conditions", "contacts"] as const;

function isCopy(value: unknown): value is CardCopy {
  if (typeof value !== "object" || value === null) return false;
  const { owner, card } = value as Partial<CardCopy>;
  if (typeof owner !== "string" || typeof card !== "object" || card === null) return false;
  // eslint-disable-next-line security/detect-object-injection -- a fixed set of names
  const hasLists = LISTS.every((name) => Array.isArray(card[name]));
  return hasLists && !Number.isNaN(Date.parse(card.updatedAt));
}

/** One after the other, so that a slow write never brings back a copy that was removed. */
const inTurn = oneByOne();

async function read(): Promise<CardCopy | null> {
  try {
    const copy: unknown = JSON.parse((await parts.read()) ?? "null");
    return isCopy(copy) ? copy : null;
  } catch {
    return null;
  }
}

const write = (copy: CardCopy, isWanted: () => boolean) =>
  parts.write(JSON.stringify(copy), isWanted);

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
      await parts.remove();
      return null;
    }
    const copy = { owner, card };
    if (JSON.stringify(card) !== JSON.stringify(before.card)) await write(copy, isWanted);
    return copy;
  });
}

/** Fails if some of it may still be there. */
export const removeCardCopy = (): Promise<void> => inTurn(parts.remove);
