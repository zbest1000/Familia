// For whom the widgets, the watch and Siri are at the moment, in a way that tells nobody who it is.
//
// `turn` is random, and another one for each sign-in: nothing of the one before counts any more.
// `owner` is the same whenever the same person signs in on this phone, so that what they marked on
// a watch before their session ended can still be sent. It is a hash with a salt that never leaves
// the phone. The salt stays after they sign out: it says nothing about anyone.

import { GlanceWhose, readGlanceFile } from "@familia/domain";
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";

import { onlyHere } from "../in-parts";

const WHOSE_KEY = "familia.glance.whose";
const SALT_KEY = "familia.glance.salt";

async function salt(): Promise<string> {
  const kept = await SecureStore.getItemAsync(SALT_KEY);
  if (kept) return kept;
  const made = randomUUID();
  await SecureStore.setItemAsync(SALT_KEY, made, onlyHere());
  return made;
}

export const ownerOf = async (userId: string): Promise<string> =>
  digestStringAsync(CryptoDigestAlgorithm.SHA256, `${await salt()}:${userId}`);

/** Null if nobody was signed in, or if it can't be made out. Fails while the phone can't be read. */
export const readWhose = async (): Promise<GlanceWhose | null> =>
  readGlanceFile(GlanceWhose, await SecureStore.getItemAsync(WHOSE_KEY));

/** A new turn, for someone who has signed in. */
export async function beginTurn(owner: string): Promise<GlanceWhose> {
  const whose: GlanceWhose = { v: 1, turn: randomUUID(), owner };
  await SecureStore.setItemAsync(WHOSE_KEY, JSON.stringify(whose), onlyHere());
  return whose;
}

export const removeWhose = (): Promise<void> => SecureStore.deleteItemAsync(WHOSE_KEY);
