import { useDrafts } from "../../lib/drafts";

import type { Pregnancy } from "@familia/domain";

export const checkInDraft = (pregnancyId: string): string => `weeks-check-in:${pregnancyId}`;
/** `before`: the one whose date is changed, or null for a start. */
export const dateDraft = (before: string | null): string => `weeks-date:${before ?? "new"}`;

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
