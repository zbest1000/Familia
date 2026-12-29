// A text of any length in expo-secure-store, which takes only little for one key. It is encrypted
// there, and never in a backup or on another phone. Whoever uses it lets one thing go after the
// other: a slow write must never bring back what was removed meanwhile.

import * as SecureStore from "expo-secure-store";

/** What every phone takes for one key. */
const PART = 1800;
/** Far more than anything here needs. */
const MOST_PARTS = 200;

export const onlyHere = (): SecureStore.SecureStoreOptions => ({
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
});

/** Letters of other alphabets as `\u…`, so that each part has as many bytes as characters. */
const asciiOf = (json: string): string =>
  Array.from({ length: json.length }, (_, at) => {
    const code = json.charCodeAt(at);
    return code < 128 ? json.charAt(at) : `\\u${code.toString(16).padStart(4, "0")}`;
  }).join("");

export type InParts = {
  /** Null if there is none. It fails if the phone can't read it, such as while it is locked. */
  read: () => Promise<string | null>;
  /** `isWanted` is asked before and after. If it fails, nothing is left of it. */
  write: (json: string, isWanted: () => boolean) => Promise<void>;
  /** Fails if some of it may still be there. */
  remove: () => Promise<void>;
};

/** `key` has how many parts there are. Written last and removed last: without it there is nothing. */
export function inParts(key: string): InParts {
  const partKey = (at: number) => `${key}.${at}`;
  const countNow = async (): Promise<number> => {
    const count = Number(await SecureStore.getItemAsync(key));
    return Number.isInteger(count) && count > 0 && count <= MOST_PARTS ? count : 0;
  };

  async function read(): Promise<string | null> {
    const count = await countNow();
    const parts: string[] = [];
    for (let at = 0; at < count; at++) {
      parts.push((await SecureStore.getItemAsync(partKey(at))) ?? "");
    }
    return parts.join("") || null;
  }

  async function write(json: string, isWanted: () => boolean): Promise<void> {
    // Someone else may be here by now, with something of their own.
    if (!isWanted()) throw new Error("not wanted any more");
    const text = asciiOf(json);
    const parts = Array.from({ length: Math.ceil(text.length / PART) }, (_, at) =>
      text.slice(at * PART, (at + 1) * PART),
    );
    try {
      if (parts.length > MOST_PARTS) throw new Error("too large");
      // With the higher count at once: then every part can be found again, also if this stops.
      const most = Math.max(parts.length, await countNow());
      await SecureStore.setItemAsync(key, String(most), onlyHere());
      for (const [at, part] of parts.entries()) {
        await SecureStore.setItemAsync(partKey(at), part, onlyHere());
      }
      for (let at = parts.length; at < most; at++) await SecureStore.deleteItemAsync(partKey(at));
      await SecureStore.setItemAsync(key, String(parts.length), onlyHere());
      if (!isWanted()) throw new Error("not wanted any more");
    } catch (err) {
      // Half of it would be nothing, and the one from before is out of date.
      await remove().catch(() => undefined);
      throw err;
    }
  }

  async function remove(): Promise<void> {
    // Not `countNow`: a number that makes no sense must not leave parts behind.
    if ((await SecureStore.getItemAsync(key)) === null) return;
    const count = (await countNow()) || MOST_PARTS;
    for (let at = 0; at < count; at++) await SecureStore.deleteItemAsync(partKey(at));
    await SecureStore.deleteItemAsync(key);
  }

  return { read, write, remove };
}

/** Runs one job after the other, also after one that failed. */
export function oneByOne(): <T>(job: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve();
  return (job) => {
    const done = last.then(job);
    last = done.catch(() => undefined);
    return done;
  };
}
