"use client";

import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { CALLS } from "@/lib/records/calls";

import type { RecordKind, SavedRecord } from "@/lib/records/kinds";

export type Loaded =
  | { is: "loading" | "failed" }
  /** Removed, or never there. */
  | { is: "gone" }
  | { is: "here"; record: SavedRecord };

/** One saved record, for its page and for the form that changes it. */
export function useRecord(kind: RecordKind, id: string) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });

  const load = useCallback(async () => {
    try {
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      setLoaded({ is: "here", record: await CALLS[kind].get(id) });
    } catch (err) {
      setLoaded({ is: isNotFound(err) ? "gone" : "failed" });
    }
  }, [kind, id]);
  const retry = useCallback(() => {
    setLoaded({ is: "loading" });
    void load();
  }, [load]);

  useEffect(() => void load(), [load]);
  return { loaded, load, retry };
}
