import { t } from "@familia/copy";
import { isUnauthorized, mayHaveWorked } from "@familia/sdk";
import { randomUUID } from "expo-crypto";
import { useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { useDrafts } from "../../lib/drafts";
import { notice } from "../../lib/notice";
import { useHere } from "../../lib/use-here";
import { whyNotSurelySaved } from "../../lib/why-failed";

import type { DosePage } from "./use-doses";

/** The second tap of a double tap would undo what the first one did. */
const DOUBLE_TAP_MS = 700;
/** Not either if the clock was set back in between: then they could not tap for long. */
const isDoubleTap = (endedAt: number) => Math.abs(Date.now() - endedAt) < DOUBLE_TAP_MS;
/** Whoever says after this time that they took one as needed means another one. */
const SAME_FOR_MS = 5 * 60 * 1000;

/** What became of a tap. */
export type SaidOfTap = {
  text: string;
  failed: boolean;
  /** Nobody knows if it was saved. That is no mistake, and not red. */
  isUnsure: boolean;
  /**
   * The page goes to it a second time: a line came above all doses since, or went, and they have
   * not touched the page meanwhile. Else it would move away under their thumb.
   */
  goesAgain: boolean;
};

/**
 * Sends one tap, such as "I took it", and says what became of it. `page` is that of `useDoses`. It
 * loads again after every try, so that the screen shows what is saved also if the answer was lost.
 * The same tap can't be sent twice at once, also if they leave the screen and come back meanwhile.
 */
export function useSend(name: string, page: DosePage) {
  const { all, latest, change, forget } = useDrafts();
  const { busy = false } = all.get(name) ?? {};
  const [said, setSaid] = useState<SaidOfTap | null>(null);
  const isHere = useHere();
  const endedAt = useRef(0);

  const sayDone = (text: string) =>
    setSaid({ text, failed: false, isUnsure: false, goesAgain: false });

  function tellWhy(err: unknown) {
    const why = (failed: string, unsure: string) => whyNotSurelySaved(err, { failed, unsure });
    if (isHere()) {
      const text = why(t("en", "doses.failed"), t("en", "doses.unsure"));
      setSaid({ text, failed: true, isUnsure: mayHaveWorked(err), goesAgain: false });
      return AccessibilityInfo.announceForAccessibility(text);
    }
    // Someone else may look at the phone by now, so it says nothing about health.
    if (isUnauthorized(err)) return;
    notice.show(why(t("en", "doses.left.failed"), t("en", "doses.left.unsure")));
  }

  /**
   * `done` is what a screen reader says once it is saved, and the screen too if `show`. `draftId`
   * is the same for a try that follows soon on one that was not answered.
   */
  async function send(
    request: (draftId: string) => Promise<unknown>,
    { done, show = false }: { done: string; show?: boolean },
  ): Promise<void> {
    if (latest(name).busy || isDoubleTap(endedAt.current)) return;
    const { tried: before } = latest(name);
    const age = Date.now() - (before?.since ?? 0);
    const isSame = before && age >= 0 && age <= SAME_FOR_MS;
    const tried = isSame ? before : { id: randomUUID(), since: Date.now(), answers: [] };
    change(name, { busy: true, tried });
    setSaid(null);
    let failedAt: { isLost: boolean; touches: number } | null = null;
    try {
      await request(tried.id);
      if (isHere()) {
        if (show) sayDone(done);
        else AccessibilityInfo.announceForAccessibility(done);
      }
      change(name, { tried: undefined });
    } catch (err) {
      tellWhy(err);
      failedAt = { isLost: page.isLost.current, touches: page.touches.current };
    }
    await page.reload();
    const goesAgain =
      failedAt !== null &&
      failedAt.isLost !== page.isLost.current &&
      failedAt.touches === page.touches.current;
    if (goesAgain && isHere()) setSaid((last) => last && { ...last, goesAgain });
    if (latest(name).tried) change(name, { busy: false });
    else forget(name);
    endedAt.current = Date.now();
  }

  return { busy, said, send };
}
