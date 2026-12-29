import { t, type CopyKey } from "@familia/copy";
import { isNotFound, isUnauthorized, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { notice } from "../lib/notice";
import { sayNext } from "../lib/say-next";
import { useHere } from "../lib/use-here";
import { whyFailed } from "../lib/why-failed";
import { AskSheet, Button } from "../ui";

type Words = Record<
  | (
      | "open"
      | "title"
      | "unsureTitle"
      | "about"
      | "yes"
      | "no"
      | "failed"
      | "unsure"
      | "notYet"
      | "done"
    )
  // If they left the screen meanwhile.
  | ("leftFailed" | "leftUnsure"),
  CopyKey
>;

/** What is said of a record, if the page has no words of its own. Never which one it is. */
const OF_RECORD: Words = {
  open: "record.remove",
  title: "record.removeTitle",
  // The same for all: it is asked while nobody knows.
  unsureTitle: "phone.rec.wasRemoved",
  about: "record.removeAbout",
  yes: "record.removeYes",
  no: "record.removeNo",
  failed: "record.removeFailed",
  unsure: "record.removeUnsure",
  notYet: "record.removeNotYet",
  done: "left.removal.done",
  leftFailed: "left.removal.failed",
  leftUnsure: "left.removal.unsure",
};

/**
 * The quiet button below something, that deletes it for good after a question. If the answer gets
 * lost it looks whether it is still there, and only says what is certain. So it is everywhere.
 */
export function Removal({
  words: own,
  disabled = false,
  remove,
  look,
  forget,
  onAsk,
  onGone,
}: {
  words?: Partial<Words>;
  disabled?: boolean;
  remove: () => Promise<unknown>;
  /** Loads it. */
  look: () => Promise<unknown>;
  /** It is gone, also if they have left the page: what they were changing in it has nowhere to go. */
  forget?: () => void;
  /** The question opens or closes. */
  onAsk?: () => void;
  /** Goes to another page, which says that it is done. */
  onGone: () => void;
}) {
  const words = { ...OF_RECORD, ...own };
  const [isAsking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The answer was lost, so it may be gone, or still go. */
  const [isUnsure, setUnsure] = useState(false);
  /** It was there when they looked last. */
  const [isStillThere, setStillThere] = useState(false);
  const isHere = useHere();

  function ask(now: boolean) {
    setAsking(now);
    setProblem(null);
    setUnsure(false);
    setStillThere(false);
    onAsk?.();
  }

  function tell(text: string, unsure: boolean, err?: unknown, isThere = false) {
    if (!isHere()) {
      // Someone else may look at the phone by now, if they are signed out.
      if (isUnauthorized(err)) return;
      return notice.show(t("en", unsure ? words.leftUnsure : words.leftFailed));
    }
    setProblem(text);
    setUnsure(unsure);
    setStillThere(isThere);
    setBusy(false);
    AccessibilityInfo.announceForAccessibility(text);
  }
  function finish() {
    const done = t("en", words.done);
    forget?.();
    if (!isHere()) return AccessibilityInfo.announceForAccessibility(done);
    // The sheet goes before the page does, or an iPhone would leave it over the next one.
    setAsking(false);
    sayNext(done);
    onGone();
  }

  /** After a lost answer: only that it is gone is certain. */
  async function lookAgain() {
    setBusy(true);
    setProblem(null);
    try {
      await look();
      tell(t("en", words.notYet), true, undefined, true);
    } catch (err) {
      if (isNotFound(err)) finish();
      else tell(t("en", words.unsure), true, err);
    }
  }

  async function onYes() {
    setBusy(true);
    setProblem(null);
    try {
      await remove();
    } catch (err) {
      // Gone already is what they wanted, and maybe their own first try.
      if (isNotFound(err)) return finish();
      if (mayHaveWorked(err)) return lookAgain();
      return tell(whyFailed(err, t("en", words.failed)), isUnsure, err);
    }
    finish();
  }

  return (
    <>
      <Button
        // As below every record: changing is the usual thing to do, and this is not.
        look="quiet"
        label={t("en", words.open)}
        disabled={disabled}
        onPress={() => ask(true)}
      />
      <AskSheet
        isOpen={isAsking}
        title={t("en", isUnsure && !isStillThere ? words.unsureTitle : words.title)}
        text={t("en", words.about)}
        yes={t("en", words.yes)}
        no={t("en", words.no)}
        again={
          isUnsure
            ? {
                label: t("en", "record.lookAgain"),
                onPress: () => void lookAgain(),
                isStillThere,
              }
            : undefined
        }
        busy={busy}
        problem={problem}
        onYes={() => void onYes()}
        onNo={() => ask(false)}
      />
    </>
  );
}
