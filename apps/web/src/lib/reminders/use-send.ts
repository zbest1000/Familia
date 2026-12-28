"use client";

import { type CopyKey, t } from "@familia/copy";
import { MOST_REMINDERS } from "@familia/domain";
import { isNotFound, reminderProblem } from "@familia/sdk";
import { useState } from "react";

import { useSaving } from "@/lib/saving";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { Reminders } from "@familia/domain";

/**
 * Sends one change of the reminders, and says why if that fails. The list that comes back is
 * null then, and also if the page was left: a message on the page where they are says what
 * became of it, and not what the reminder is of.
 */
export function useSend(key: string) {
  const { busy, begin, end, draftId, endDraft, isHere, tell } = useSaving(key);
  const [error, setError] = useState<string | null>(null);

  async function send(
    request: () => Promise<Reminders>,
    onSaved?: () => void,
  ): Promise<Reminders | null> {
    if (!begin()) return null;
    setError(null);
    const wasOnline = navigator.onLine;
    const page = { href: "/me/reminders", name: t("en", "reminders.left.page") } as const;
    try {
      const all = await request();
      onSaved?.();
      end(true);
      if (isHere()) return all;
      tell({ text: t("en", "reminders.left.saved") });
    } catch (err) {
      const code = await reminderProblem(err);
      // The next try is another one, which they are told.
      if (code === "already_saved") endDraft();
      const why = (failed: CopyKey, unsure: CopyKey) =>
        whyNotSurelySaved(err, { wasOnline, failed: t("en", failed), unsure: t("en", unsure) });
      end(false);
      if (!isHere()) {
        tell({ failed: true, text: why("reminders.left.failed", "reminders.left.unsure"), page });
      } else if (code === "too_many") {
        setError(t("en", "reminders.tooMany", { most: MOST_REMINDERS }));
      } else if (code) {
        setError(t("en", "reminders.already"));
      } else {
        const isGone = isNotFound(err);
        setError(isGone ? t("en", "reminders.gone") : why("reminders.failed", "reminders.unsure"));
      }
    }
    return null;
  }

  return { busy, error, setError, send, draftId };
}
