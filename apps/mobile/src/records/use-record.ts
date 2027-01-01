import { t } from "@familia/copy";
import { isNotFound } from "@familia/sdk";
import { useRef } from "react";

import { useLoad, type Loaded } from "../lib/use-load";

import { callsFor } from "./calls";

import type { RecordKind } from "@familia/domain";
import type { SavedRecord } from "@familia/records";

/** `isKnown`: it was here before, so it was removed. If not, nobody knows. */
export type Found = { record: SavedRecord } | { record: null; isKnown: boolean };

/** One saved record, for its screen and for the form that changes it. */
export function useRecord(kind: RecordKind, id: string): Loaded<Found> {
  const wasHere = useRef(false);
  return useLoad<Found>(
    async () => {
      try {
        const record = await callsFor(kind).get(id);
        wasHere.current = true;
        return { record };
      } catch (err) {
        if (isNotFound(err)) return { record: null, isKnown: wasHere.current };
        throw err;
      }
    },
    t("en", "phone.rec.failed.record"),
  );
}
