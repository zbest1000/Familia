"use client";

import { t } from "@familia/copy";
import { accountProblem, type Me } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useState } from "react";

import { useAgreements } from "@/lib/agreements";
import { api } from "@/lib/api";
import { MAIN_BUTTON } from "@/lib/buttons";
import { FocusedTitle } from "@/lib/focused-title";
import { TEXTS } from "@/lib/legal-texts";
import { useRefocus } from "@/lib/refocus";
import { Settled } from "@/lib/settled";
import { SignOutButton } from "@/lib/sign-out-button";
import { SupportLink } from "@/lib/support";
import { whyFailed } from "@/lib/why-failed";

type SignOut = () => Promise<boolean>;

/** In place of any page, for someone whose account can't be used as it is. */
export function AccountClosed({ user, signOut }: { user: Me; signOut: SignOut }) {
  if (user.accountState === "consent_withdrawn") {
    return (
      <Closed title={t("en", "closed.withdrawn.title")} signOut={signOut}>
        <Text>{t("en", "closed.withdrawn")}</Text>
        <Text className="mt-3">{t("en", "closed.withdrawn.next")}</Text>
        <AgreeAgain />
      </Closed>
    );
  }
  return (
    <Closed title={t("en", "closed.restricted.title")} signOut={signOut}>
      <Text>{t("en", "closed.restricted")}</Text>
      <Text className="mt-3">{t("en", "closed.restricted.kept")}</Text>
    </Closed>
  );
}

const ONLY_HEALTH_DATA = ["health_data"] as const;

function AgreeAgain() {
  const { agreed, showNewer, boxes } = useAgreements(ONLY_HEALTH_DATA, TEXTS);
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
      await api.acceptText("health_data", accept.health_data);
      // The page that they wanted, from the start.
      window.location.reload();
      return;
    } catch (err) {
      const isNewer = (await accountProblem(err)) === "text_changed";
      if (isNewer && (await showNewer())) return setBusy(false);
      setError(isNewer ? t("en", "agree.notHereYet") : whyFailed(err, t("en", "agree.failed")));
    }
    setBusy(false);
    refocus();
  }

  return (
    <Settled className="mt-6">
      <form ref={area} onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3">
        {boxes}
        <button type="submit" data-focus disabled={busy} className={MAIN_BUTTON}>
          {t("en", "closed.agreeAgain")}
        </button>
        {error ? (
          <Text role="alert" emphasis="error" className="text-sm">
            {error}
          </Text>
        ) : null}
      </form>
    </Settled>
  );
}

function Closed({
  title,
  signOut,
  children,
}: {
  title: string;
  signOut: SignOut;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <FocusedTitle>{title}</FocusedTitle>
      <div className="mt-4">{children}</div>
      <Card className="mt-8 flex flex-col items-start gap-6">
        <div className="max-w-full space-y-1">
          <Heading level={2} className="!text-xl">
            {t("en", "support.title")}
          </Heading>
          <SupportLink />
        </div>
        <div className="flex flex-col items-start gap-1 text-sm">
          <Heading level={2} className="!text-xl">
            {t("en", "closed.signIn")}
          </Heading>
          <a href="/me/security" className="py-1 underline">
            {t("en", "secondStep.title")}
          </a>
          <a href="/me/sessions" className="py-1 underline">
            {t("en", "sessions.title")}
          </a>
        </div>
        <SignOutButton signOut={signOut} />
      </Card>
    </main>
  );
}
