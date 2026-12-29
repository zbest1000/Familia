import { changedSince, isNotFound } from "@familia/sdk";
import { useState } from "react";

import { useLoad, type Loaded } from "../../ui";

/** The record, or that it was deleted. */
export type Saved<T> = T | "gone";

/**
 * One saved record, for its screen and for the form that changes it. `learn` takes what a refused
 * change says about it: the record as it is now, that it is gone, or null if it says neither.
 */
export function useSaved<T extends { updatedAt: string }>(
  get: () => Promise<T>,
  otherwise: string,
): Loaded<Saved<T>> & { learn: (err: unknown) => Promise<Saved<T> | null> } {
  const loaded = useLoad<Saved<T>>(
    () =>
      get().catch((err: unknown) => {
        if (isNotFound(err)) return "gone";
        throw err;
      }),
    otherwise,
  );
  const [learned, setLearned] = useState<Saved<T> | null>(null);

  async function learn(err: unknown): Promise<Saved<T> | null> {
    const now = isNotFound(err) ? "gone" : ((await changedSince(err)) as T | null);
    if (now) setLearned(now);
    return now;
  }

  return { ...loaded, data: newest(loaded.data, learned), learn };
}

/** The screen may have loaded it again since. What is deleted never comes back. */
function newest<T extends { updatedAt: string }>(
  one: Saved<T> | null,
  other: Saved<T> | null,
): Saved<T> | null {
  if (!one || !other) return one;
  if (one === "gone" || other === "gone") return "gone";
  return Date.parse(other.updatedAt) > Date.parse(one.updatedAt) ? other : one;
}
