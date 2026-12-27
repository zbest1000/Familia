"use client";

import { type CopyKey, t } from "@familia/copy";
import { accountProblem, type Agreements } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, useState } from "react";

import { useAgreements } from "@/lib/agreements";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { type Kind, type Texts, TEXTS } from "@/lib/legal-texts";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { whyFailed } from "@/lib/why-failed";

/**
 * What we promise, and the agreements that someone needs for an account. `onAgreed` sends
 * them, and gives true if this form is done with. What it throws is said here.
 */
export function AgreeForm({
  kinds,
  texts = TEXTS,
  changed,
  whatHappens,
  disabled = false,
  onAgreed,
  onBack,
}: {
  kinds: readonly Kind[];
  texts?: Texts;
  /** The texts that they agreed to in an older version. */
  changed?: readonly Kind[];
  /** What Continue does with their details, if it does anything. */
  whatHappens?: CopyKey;
  /** While something else of the page works. */
  disabled?: boolean;
  onAgreed: (accept: Agreements) => Promise<boolean>;
  onBack?: () => void;
}) {
  const { agreed, showNewer, boxes } = useAgreements(kinds, texts, changed);
  const { area, refocus } = useRefocus<HTMLFormElement>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const accept = agreed();
    if (!accept) return;
    setBusy(true);
    try {
      if (await onAgreed(accept)) return;
    } catch (err) {
      const isNewer = (await accountProblem(err)) === "text_changed";
      if (isNewer && (await showNewer())) return setBusy(false);
      setError(isNewer ? t("en", "agree.notHereYet") : whyFailed(err, t("en", "agree.failed")));
    }
    setBusy(false);
    refocus();
  }

  return (
    <>
      <div className="mt-4 space-y-3">
        <Text>
          {t("en", "promise.line1")} {t("en", "promise.line2")}
        </Text>
        <Text>{t("en", "agree.noAdvice")}</Text>
      </div>
      {/* noValidate: the browser would say what is missing in its own words. */}
      <Settled className="mt-6">
        <form
          ref={area}
          noValidate
          onSubmit={(e) => void onSubmit(e)}
          className="flex flex-col gap-3"
        >
          {boxes}
          {whatHappens ? (
            <Text emphasis="secondary" className="mt-2 text-sm">
              {t("en", whatHappens)}
            </Text>
          ) : null}
          <button type="submit" data-focus disabled={busy || disabled} className={MAIN_BUTTON}>
            {t("en", "action.continue")}
          </button>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
          {onBack ? (
            <button
              type="button"
              disabled={busy || disabled}
              onClick={onBack}
              className={SECOND_BUTTON}
            >
              {t("en", "action.back")}
            </button>
          ) : null}
        </form>
      </Settled>
    </>
  );
}
