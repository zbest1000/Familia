"use client";

import { type CopyKey, t } from "@familia/copy";
import { accountProblem, type Agreements } from "@familia/sdk";
import { Text } from "@familia/ui-web";
import { type FormEvent, useState } from "react";

import { useAgreements } from "@/lib/agreements";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { whyFailed } from "@/lib/why-failed";

import type { Kind } from "@/lib/legal-texts";

/**
 * What we promise, and the agreements that someone needs for an account. `onAgreed` sends
 * them, and gives true if this form is done with. What it throws is said here.
 */
export function AgreeForm({
  kinds,
  changed,
  whatHappens,
  onAgreed,
  onBack,
}: {
  kinds: readonly Kind[];
  /** The texts that they agreed to in an older version. */
  changed?: readonly Kind[];
  /** What Continue does with their details, if it does anything. */
  whatHappens?: CopyKey;
  onAgreed: (accept: Agreements) => Promise<boolean>;
  onBack?: () => void;
}) {
  const { agreed, showNewer, boxes } = useAgreements(kinds, changed);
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
      if (!isNewer) setError(whyFailed(err, t("en", "agree.failed")));
      else if (!(await showNewer())) setError(t("en", "agree.notHereYet"));
    }
    setBusy(false);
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
      <form noValidate onSubmit={(e) => void onSubmit(e)} className="mt-6 flex flex-col gap-3">
        {boxes}
        {whatHappens ? (
          <Text emphasis="secondary" className="mt-2 text-sm">
            {t("en", whatHappens)}
          </Text>
        ) : null}
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", "action.continue")}
        </button>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
        {onBack ? (
          <button type="button" disabled={busy} onClick={onBack} className={SECOND_BUTTON}>
            {t("en", "action.back")}
          </button>
        ) : null}
      </form>
    </>
  );
}
