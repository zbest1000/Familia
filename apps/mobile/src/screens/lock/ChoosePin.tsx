import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, BackHandler } from "react-native";

import { whyWeak } from "../../lib/lock/pin";
import { Button } from "../../ui/Button";

import { useDigits, useWhenLeft } from "./AskPin";
import { LockFrame } from "./LockFrame";

type Step = "choose" | "again" | "keeping";

/** Back on an Android phone, while there is a step to go back to. Also where there is no navigator. */
function useBackTo(back: (() => void) | null): void {
  const now = useRef(back);
  now.current = back;
  const isOn = back !== null;
  useEffect(() => {
    if (!isOn) return undefined;
    const button = BackHandler.addEventListener("hardwareBackPress", () => {
      now.current?.();
      return true;
    });
    return () => button.remove();
  }, [isOn]);
}

/** Two steps: a new PIN, and the same once more. One that is easy to guess isn't taken. */
export function ChoosePin({
  title,
  about,
  refuses,
  keep,
  card,
  ways,
  waysHigh,
  isInPages,
}: {
  title: string;
  about?: string;
  /** One more reason not to take it, in words. */
  refuses?: (pin: string) => string | null;
  /** If it fails, it says that the phone couldn't keep it, and begins anew. */
  keep: (pin: string) => Promise<void>;
  card?: ReactNode;
  ways?: ReactNode;
  waysHigh?: number;
  isInPages?: boolean;
}) {
  const [step, setStep] = useState<Step>("choose");
  const [problem, setProblem] = useState<string | null>(null);
  const first = useRef("");

  function startAgain(why: string | null = null) {
    first.current = "";
    clear();
    setStep("choose");
    setProblem(why);
    if (why) AccessibilityInfo.announceForAccessibility(why);
  }
  async function onAll(pin: string) {
    if (step === "choose") {
      const weak = whyWeak(pin);
      const why = weak ? t("en", `phone.lock.weak.${weak}`) : (refuses?.(pin) ?? null);
      if (why) return startAgain(why);
      first.current = pin;
      clear();
      return setStep("again");
    }
    if (pin !== first.current) return startAgain(t("en", "phone.lock.different"));
    setStep("keeping");
    first.current = "";
    // The one page of the three that takes a moment, and its title stays the same.
    AccessibilityInfo.announceForAccessibility(t("en", "phone.lock.saving"));
    await keep(pin).catch(() => startAgain(t("en", "phone.lock.notKept")));
  }
  const { clear, pad } = useDigits(
    (pin) => void onAll(pin),
    () => setProblem(null),
  );
  useBackTo(step === "again" ? startAgain : null);
  // The first one waits for the second, and nobody else may enter that.
  useWhenLeft(() => {
    if (step === "again" && first.current !== "") startAgain();
  });

  const isFirst = step === "choose";
  return (
    <LockFrame
      step={isFirst ? "choose" : "again"}
      title={isFirst ? title : t("en", "phone.lock.again")}
      line={
        step === "keeping"
          ? { text: t("en", "phone.lock.saving") }
          : problem
            ? { text: problem, is: "problem" }
            : isFirst && about
              ? { text: about }
              : null
      }
      more={
        isFirst ? (
          <Text
            variant="bodySmall"
            emphasis="secondary"
            style={{ alignSelf: "center", textAlign: "center" }}
          >
            {t("en", "phone.lock.make.hint")}
          </Text>
        ) : null
      }
      pad={{ ...pad, isOff: false, isBusy: step === "keeping" }}
      card={card}
      ways={
        isFirst ? (
          ways
        ) : (
          <Button
            look="quiet"
            label={t("en", "phone.lock.startAgain")}
            disabled={step === "keeping"}
            onPress={() => startAgain()}
            style={{ alignSelf: "center" }}
          />
        )
      }
      {...(waysHigh !== undefined && { waysHigh })}
      {...(isInPages && { isInPages })}
    />
  );
}
