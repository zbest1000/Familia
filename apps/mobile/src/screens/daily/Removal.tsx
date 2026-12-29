import { t, type CopyKey } from "@familia/copy";
import { isNotFound, isUnauthorized, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { notice } from "../../lib/notice";
import { sayNext } from "../../lib/say-next";
import { whyFailed } from "../../lib/why-failed";
import { AskSheet, Button } from "../../ui";

import { useHere } from "./use-here";

type Words = Record<
  | ("open" | "title" | "about" | "yes" | "no" | "failed" | "unsure" | "notYet" | "done")
  // If they left the screen meanwhile.
  | ("leftFailed" | "leftUnsure"),
  CopyKey
>;

/**
 * Deletes something for good, after a question. If the answer gets lost it looks whether the
 * record is still there, and only says what is certain.
 */
export function Removal({
  words,
  disabled = false,
  remove,
  look,
  onGone,
}: {
  words: Words;
  disabled?: boolean;
  remove: () => Promise<unknown>;
  /** Loads it. */
  look: () => Promise<unknown>;
  /** Goes to another page, which says that it is done. */
  onGone: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The answer was lost, so it may be gone, or still go. */
  const [isUnsure, setUnsure] = useState(false);
  const isHere = useHere();

  function ask(now: boolean) {
    setAsking(now);
    setProblem(null);
    setUnsure(false);
  }

  function tell(text: string, unsure: boolean, err?: unknown) {
    if (!isHere()) {
      // Someone else may look at the phone by now, if they are signed out.
      if (isUnauthorized(err)) return;
      return notice.show(t("en", unsure ? words.leftUnsure : words.leftFailed));
    }
    setProblem(text);
    setUnsure(unsure);
    setBusy(false);
    AccessibilityInfo.announceForAccessibility(text);
  }
  function finish() {
    if (!isHere()) return;
    sayNext(t("en", words.done));
    onGone();
  }

  /** After a lost answer: only that it is gone is certain. */
  async function lookAgain() {
    setBusy(true);
    setProblem(null);
    try {
      await look();
      tell(t("en", words.notYet), true);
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
        title={t("en", words.title)}
        text={t("en", words.about)}
        yes={t("en", words.yes)}
        // It can't be kept any more if it is being deleted.
        no={t("en", isUnsure ? "action.notNow" : words.no)}
        again={
          isUnsure
            ? { label: t("en", "record.lookAgain"), onPress: () => void lookAgain() }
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
