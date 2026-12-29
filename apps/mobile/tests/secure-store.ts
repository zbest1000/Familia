import { vi } from "vitest";

/** What the phone keeps. A test can look into it, and empties it itself. */
export const kept = new Map<string, string>();

export const getItemAsync = async (key: string) => kept.get(key) ?? null;
export const setItemAsync = vi.fn(
  async (key: string, value: string): Promise<void> => void kept.set(key, value),
);
export const deleteItemAsync = async (key: string) => void kept.delete(key);
