"use client";

import { isNotFound } from "@familia/sdk";
import { useCallback, useEffect, useState } from "react";

import { CALLS } from "@/lib/records/calls";

import type { RecordKind, SavedRecord } from "@/lib/records/kinds";

export type Loaded =
  | { is: "loading" | "failed" }
  /** `known`: it was here before, so it was removed. If not, the address may be wrong. */
  | { is: "gone"; known: boolean }
  | { is: "here"; record: SavedRecord };

/** One saved record, for its page and for the form that changes it. */
export function useRecord(kind: RecordKind, id: string) {
  const [loaded, setLoaded] = useState<Loaded>({ is: "loading" });

  const load = useCallback(async () => {
    try {
      // eslint-disable-next-line security/detect-object-injection -- one of five names
      setLoaded({ is: "here", record: await CALLS[kind].get(id) });
    } catch (err) {
      setLoaded((before) => {
        if (!isNotFound(err)) return { is: "failed" };
        return {
          is: "gone",
          known: before.is === "here" || (before.is === "gone" && before.known),
        };
      });
    }
  }, [kind, id]);
  const retry = useCallback(() => {
    setLoaded({ is: "loading" });
    void load();
  }, [load]);

  useEffect(() => void load(), [load]);
  return { loaded, load, retry };
}
