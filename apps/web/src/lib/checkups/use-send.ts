"use client";

import { type CopyKey, t } from "@familia/copy";
import { type CheckupProblem, checkupProblem, isNotFound } from "@familia/sdk";
import { useState } from "react";

import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Checkups } from "@familia/domain";

const PROBLEMS: Record<CheckupProblem, CopyKey> = {
  already_saved: "checkups.done.already",
  too_many: "checkups.done.tooMany",
  future: "checkups.done.future",
  before_birth: "checkups.done.beforeBirth",
  past: "checkups.change.past",
};

/**
 * Sends one form about a checkup, and says why if that fails. The list that comes back is null
 * then, and also if the page was left: a message on the page where they are says what became
 * of it, without saying that it was a checkup.
 */
export function useSend(key: string) {
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const [error, setError] = useState<string | null>(null);

  async function send(
    request: () => Promise<Checkups>,
    onSaved?: () => void,
  ): Promise<Checkups | null> {
    if (!begin()) return null;
    setError(null);
    const wasOnline = navigator.onLine;
    const page = { href: "/me/checkups", name: t("en", "left.record.page") } as const;
    try {
      const checkups = await request();
      onSaved?.();
      end(true);
      if (isHere()) return checkups;
      tell({ text: t("en", "left.record.saved") });
    } catch (err) {
      const code = await checkupProblem(err);
      // The next try is another one, which they are told.
      if (code === "already_saved") endDraft();
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      end(false);
      if (isHere()) {
        // eslint-disable-next-line security/detect-object-injection -- one of five names
        const known = code ? PROBLEMS[code] : isNotFound(err) ? "checkups.gone" : null;
        setError(known ? t("en", known) : why("form.failed", "form.unsure"));
      } else {
        const text = why("left.record.failed", "left.record.unsure");
        tell({ failed: true, text, page });
      }
    }
    return null;
  }

  return { busy, error, setError, send, draftId };
}
