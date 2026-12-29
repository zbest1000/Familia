/** What is kept on the pretend phone. Each test file has one of its own. */
export const kept = new Map<string, string>();

export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
export const getItemAsync = async (key: string): Promise<string | null> => kept.get(key) ?? null;
export const setItemAsync = async (key: string, value: string): Promise<void> =>
  void kept.set(key, value);
export const deleteItemAsync = async (key: string): Promise<void> => void kept.delete(key);
import { vi } from "vitest";

/** What the phone keeps. A test can look into it, and empties it itself. */
export const kept = new Map<string, string>();

export const getItemAsync = async (key: string) => kept.get(key) ?? null;
export const setItemAsync = vi.fn(
  async (key: string, value: string): Promise<void> => void kept.set(key, value),
);
export const deleteItemAsync = async (key: string) => void kept.delete(key);
