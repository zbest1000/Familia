"use client";

import { t, WITHDRAWING } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, useRef, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { type Kind, KINDS, TEXTS } from "@/lib/legal-texts";
import { tellOtherTabs } from "@/lib/other-tabs";
import { useRefocus } from "@/lib/refocus";
import { useSession } from "@/lib/session";
import { Settled } from "@/lib/settled";
import { SupportLink } from "@/lib/support";
import { whyNotSaved } from "@/lib/why-failed";

import type { AccountConsent } from "@familia/domain";

/** How each agreement ends. A new kind needs one too. */
const HOW_IT_ENDS: Record<Kind, () => ReactNode> = {
  terms: () => (
    <div className="w-full">
      <Text className="text-sm">{t("en", "privacy.terms.end")}</Text>
      <SupportLink />
    </div>
  ),
  health_data: () => <WithdrawHealthData />,
};

/** The agreement that counts now: the last one of its kind that wasn't withdrawn. */
const latest = (consents: AccountConsent[], kind: Kind) =>
  consents.filter((consent) => consent.kind === kind && !consent.withdrawnAt).at(-1);

const day = (time: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(new Date(time));

export default function PrivacyPage() {
  const { user } = useSession();
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "privacy.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "privacy.intro")}
      </Text>
      <div className="mt-6 space-y-4">
        {KINDS.map((kind) => {
          const consent = latest(user.consents, kind);
          if (!consent) return null;
          // eslint-disable-next-line security/detect-object-injection -- one of two names
          const [{ title }, End] = [TEXTS[kind], HOW_IT_ENDS[kind]];
          return (
            <section key={kind} aria-labelledby={`text-${kind}`}>
              <Card className="flex flex-col items-start gap-3">
                <div>
                  <Heading level={2} id={`text-${kind}`} className="!text-xl">
                    {title}
                  </Heading>
                  <Text className="mt-1 text-sm">
                    {t("en", "privacy.agreed", { date: day(consent.acceptedAt) })}
                  </Text>
                  <Text emphasis="secondary" className="text-sm">
                    {t("en", "legal.version", { version: consent.version })}
                  </Text>
                </div>
                <Link
                  href={`/legal/${kind}?version=${consent.version}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center text-sm underline"
                >
                  {t("en", "agree.read", { title })}
                </Link>
                <End />
              </Card>
            </section>
          );
        })}
      </div>
    </main>
  );
}

function WithdrawHealthData() {
  const { refresh } = useSession();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  function ask(now: boolean) {
    setAsking(now);
    setError(null);
    refocus();
  }

  async function onWithdraw() {
    setBusy(true);
    setError(null);
    try {
      await api.withdrawHealthData();
    } catch (err) {
      setError(whyNotSaved(err, t("en", "privacy.withdraw.unsure")));
      setBusy(false);
      return refocus(confirm.current);
    }
    // The health pages in the other tabs close too.
    tellOtherTabs();
    await refresh();
  }

  if (!asking) {
    return (
      <Settled key="ask">
        <div ref={area}>
          <button type="button" data-focus onClick={() => ask(true)} className={SECOND_BUTTON}>
            {t("en", "privacy.withdraw")}
          </button>
        </div>
      </Settled>
    );
  }
  // Another one than before, because a press counts only once its step has settled.
  return (
    <Settled key="asking" className="w-full">
      <div ref={area} className="flex w-full flex-col items-start gap-3">
        <Heading level={3} data-focus tabIndex={-1} className="!text-base outline-none">
          {t("en", "privacy.withdraw.title")}
        </Heading>
        <Text className="text-sm">{WITHDRAWING}</Text>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => ask(false)}
            className={SECOND_BUTTON}
          >
            {t("en", "privacy.withdraw.no")}
          </button>
          <button
            type="button"
            ref={confirm}
            disabled={busy}
            onClick={() => void onWithdraw()}
            className={SECOND_BUTTON}
          >
            {t("en", "privacy.withdraw.yes")}
          </button>
        </div>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
      </div>
    </Settled>
  );
}
