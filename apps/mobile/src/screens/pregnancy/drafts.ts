import { useDrafts, type Draft } from "../../lib/drafts";

import type { Pregnancy } from "@familia/domain";

const CHECK_IN = "weeks-check-in:";
export const checkInDraft = (pregnancyId: string): string => `${CHECK_IN}${pregnancyId}`;
/** `before`: the one whose date is changed, or null for a start. */
export const dateDraft = (before: string | null): string => `weeks-date:${before ?? "new"}`;

/** The name of the check-in that is being saved now, if there is one. */
export const savingCheckIn = (all: ReadonlyMap<string, Draft>): string | undefined =>
  [...all].find(([name, { busy }]) => name.startsWith(CHECK_IN) && busy === true)?.[0];

/**
 * Forgets what was typed about a pregnancy and not saved. For when it is ended or deleted: the
 * person can't get to those forms any more.
 */
export function useForgetUnsaved({ id }: Pregnancy): () => void {
  const { forget } = useDrafts();
  return () => {
    forget(checkInDraft(id));
    forget(dateDraft(id));
  };
}
