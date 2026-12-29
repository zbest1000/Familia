import { t } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import { sayNext } from "../../lib/say-next";
import { whyFailed } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { AskSheet, Button } from "../../ui";

/**
 * Asks, then deletes something for good and leaves its page. If the answer was lost, it looks
 * whether it is still there: "failed" and "we don't know" are never the same sentence.
 */
export function RemoveForGood({
  title,
  text,
  unsure,
  done,
  remove,
  look,
}: {
  title: string;
  text: string;
  /** What to say if nobody knows, and looking again didn't help either. */
  unsure: string;
  /** That it is gone, for the page that they come back to. */
  done: string;
  remove: () => Promise<unknown>;
  /** Loads it once more. It fails with "not found" if it is gone. */
  look: () => Promise<unknown>;
}) {
  const go = useGo();
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [isUnsure, setIsUnsure] = useState(false);
  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  function tell(words: string) {
    setProblem(words);
    AccessibilityInfo.announceForAccessibility(words);
  }
  function onGone() {
    if (!isHere.current) return;
    sayNext(done);
    go.back();
  }

  /** Only "gone" is certain: what they asked for may still be on its way. */
  async function lookAgain() {
    try {
      await look();
    } catch (err) {
      if (isNotFound(err)) return onGone();
      setIsUnsure(true);
      return tell(unsure);
    }
    setIsUnsure(true);
    tell(t("en", "record.removeNotYet"));
  }
  async function onYes() {
    setIsUnsure(false);
    try {
      await remove();
    } catch (err) {
      if (mayHaveWorked(err)) return lookAgain();
      // Gone already is what they want.
      if (!isNotFound(err)) return tell(whyFailed(err, t("en", "record.removeFailed")));
    }
    onGone();
  }
  async function run(what: () => Promise<void>) {
    setBusy(true);
    setProblem(null);
    await what();
    setBusy(false);
  }

  return (
    <>
      <Button
        // Changing is the usual thing to do, and this is not.
        look="quiet"
        label={t("en", "record.remove")}
        onPress={() => {
          setProblem(null);
          setIsUnsure(false);
          setIsOpen(true);
        }}
      />
      <AskSheet
        {...{ isOpen, title, text, busy, problem }}
        yes={t("en", "record.removeYes")}
        no={t("en", "record.removeNo")}
        again={
          isUnsure
            ? { label: t("en", "record.lookAgain"), onPress: () => void run(lookAgain) }
            : undefined
        }
        onYes={() => void run(onYes)}
        onNo={() => setIsOpen(false)}
      />
    </>
  );
}
