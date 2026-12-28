import { useAllDrafts } from "@/lib/drafts";

import type { Pregnancy } from "@familia/domain";

export const CHECK_IN_DRAFT = "weeks-check-in";
/** `before`: the date that is changed, or "" for a start. */
export const dateDraft = (before: string) => `weeks-date-${before}`;

/**
 * Forgets what was typed about a pregnancy and not saved. For when it is ended or deleted: the
 * person can't get to those forms any more, and the browser would still ask about them.
 */
export function useForgetUnsaved({ id, basisDate }: Pregnancy): () => void {
  const { drop, latest } = useAllDrafts();
  return () => {
    const checkIn = latest(CHECK_IN_DRAFT) as { pregnancyId: string } | undefined;
    if (checkIn?.pregnancyId === id) drop(CHECK_IN_DRAFT);
    drop(dateDraft(basisDate));
  };
}
