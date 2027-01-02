import { useCallback, useRef, useState } from "react";

import { useLoad, type Loaded } from "./use-load";

/**
 * `useLoad`, for a page that must not show or use what was there before a change, not even for a
 * moment: call `anew` after each. Nothing is there until there is an answer from after it, so
 * nobody reads that something is shared still, or not any more, and no form begins with it.
 */
export function useAnew<T>(
  load: () => Promise<T>,
  otherwise: string,
): Loaded<T> & { anew: () => Promise<void> } {
  const loaded = useLoad(load, otherwise);
  const { data, failed, isOld, reload } = loaded;
  /** What was there when it changed. Each answer is another object. */
  const [before, setBefore] = useState<T | null>(null);
  const last = useRef(data);
  last.current = data;
  const anew = useCallback(async () => {
    setBefore(last.current);
    await reload();
  }, [reload]);
  const isBefore = data !== null && data === before;
  return {
    ...loaded,
    data: isBefore ? null : data,
    // Without an answer to a quiet question, `useLoad` only says that what is there is old.
    failed: failed ?? (isBefore && isOld ? otherwise : null),
    anew,
  };
}
