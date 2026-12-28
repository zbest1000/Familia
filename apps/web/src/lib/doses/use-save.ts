"use client";

import { type CopyKey, t } from "@familia/copy";
import { useState } from "react";

import { useRefocus } from "@/lib/refocus";
import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Route } from "next";

export type Said = { text: string; failed: boolean };

/**
 * Saves one thing on a page about doses, and says what became of it, there or on whatever page
 * the person is by then. `reload` runs after every try, so that the page shows what is saved
 * also if the answer was lost.
 */
export function useSave(key: string, page: Route, reload: () => Promise<void>) {
  const { busy, begin, end, isHere, tell, draftIdOfSame } = useSaving(key);
  const [said, setSaid] = useState<Said | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  /** True if it was saved. */
  async function save(send: () => Promise<unknown>, done: string | null): Promise<boolean> {
    if (!begin()) return false;
    setSaid(null);
    const wasOnline = navigator.onLine;
    const why = (err: unknown, failed: CopyKey, unsure: CopyKey) =>
      whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
    let saved = false;
    try {
      await send();
      saved = true;
      if (!isHere()) tell({ text: t("en", "doses.left.saved") });
      else if (done) setSaid({ text: done, failed: false });
    } catch (err) {
      if (isHere()) setSaid({ text: why(err, "doses.failed", "doses.unsure"), failed: true });
      else {
        const text = why(err, "doses.left.failed", "doses.left.unsure");
        tell({ failed: true, text, page: { href: page, name: t("en", "doses.left.page") } });
      }
    }
    if (isHere()) await reload();
    end(saved);
    refocus();
    return saved;
  }

  return { busy, said, setSaid, save, area, draftIdOfSame };
}
