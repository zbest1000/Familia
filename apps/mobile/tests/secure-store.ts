import { vi } from "vitest";

/** What is kept on the pretend phone. Each test file has one of its own, and empties it itself. */
export const kept = new Map<string, string>();
/** While an iPhone is locked, nothing can be read, kept or removed. */
export const lock = { isOn: false };
function ifUnlocked<T>(job: () => T): T {
  if (lock.isOn) throw new Error("locked");
  return job();
}

export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
export const getItemAsync = async (key: string): Promise<string | null> =>
  ifUnlocked(() => kept.get(key) ?? null);
export const setItemAsync = vi.fn(
  async (key: string, value: string): Promise<void> => ifUnlocked(() => void kept.set(key, value)),
);
export const deleteItemAsync = async (key: string): Promise<void> =>
  ifUnlocked(() => void kept.delete(key));
