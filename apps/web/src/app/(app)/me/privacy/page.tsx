"use client";

import {
  type ConsentKind,
  LEGAL,
  t,
  WITHDRAWING,
  WITHDRAWING_ENDS_FAMILIES,
  WITHDRAWING_NAME_AND_AGE,
} from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { KINDS } from "@/lib/legal-texts";
import { tellOtherTabs } from "@/lib/other-tabs";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";
import { SupportLink } from "@/lib/support";

import type { AccountConsent } from "@familia/domain";

/** The agreement that counts now: the last one of its kind that wasn't withdrawn. */
const latest = (consents: AccountConsent[], kind: ConsentKind) =>
  consents.filter((consent) => consent.kind === kind && !consent.withdrawnAt).at(-1);

const day = (time: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long" }).format(new Date(time));

export default function PrivacyPage() {
  const { user } = useSession();
  const mayEnd = useMayEndProposed();
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();

  /** How each agreement ends. A new kind needs one too. */
  const howItEnds: Record<ConsentKind, () => ReactNode> = {
    terms: () => (
      <div className="w-full">
        <Text className="text-sm">{t("en", "privacy.terms.end")}</Text>
        <SupportLink />
      </div>
    ),
    health_data: () => <WithdrawHealthData mayEndProposed={mayEnd} />,
    family_name_age: () => (
      <WithdrawNameAndAge
        mayEndProposed={mayEnd}
        onWithdrawn={() => {
          setSaid(t("en", "privacy.leftFamilies"));
          refocus();
        }}
      />
    ),
  };

  return (
    <main ref={area} className="mx-auto max-w-2xl px-4 py-8">
      <Heading level={1}>{t("en", "privacy.title")}</Heading>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "privacy.intro")}
      </Text>
      <Said>{said}</Said>
      <div className="mt-6 space-y-4">
        {/* What someone has agreed to is theirs to withdraw, also while there are no families. */}
        {[...KINDS, "family_name_age" as const].map((kind) => {
          const consent = latest(user.consents, kind);
          if (!consent) return null;
          // eslint-disable-next-line security/detect-object-injection -- one of three names
          const [{ title }, end] = [LEGAL[kind], howItEnds[kind]];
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
                {end()}
              </Card>
            </section>
          );
        })}
      </div>
    </main>
  );
}

/**
 * Whether a family with someone from an old invite may still wait for an answer. Withdrawing
 * ends it for the other person too. False only if there is none for sure.
 */
function useMayEndProposed(): boolean {
  const { user, familyEnabled } = useSession();
  // The API answers this only then. A teen who waits for a guardian can be here too.
  const canAsk = familyEnabled && user.accountState === "ready";
  const [mayEnd, setMayEnd] = useState(familyEnabled);
  useEffect(() => {
    if (!canAsk) return;
    let here = true;
    api.proposedFamilies().then(
      (proposed) => here && setMayEnd(proposed.length > 0),
      () => null,
    );
    return () => {
      here = false;
    };
  }, [canAsk]);
  return mayEnd;
}

const EndsProposed = () => <Text className="text-sm">{t("en", "privacy.withdraw.proposed")}</Text>;

function WithdrawHealthData({ mayEndProposed }: { mayEndProposed: boolean }) {
  const { user, refresh } = useSession();
  // Nobody is in a family without it, or asks to be.
  const mayBeInFamily = latest(user.consents, "family_name_age") !== undefined;
  return (
    <AskFirst
      open={t("en", "privacy.withdraw")}
      title={t("en", "privacy.withdraw.title")}
      yes={t("en", "privacy.withdraw.yes")}
      no={t("en", "privacy.withdraw.no")}
      failed={t("en", "privacy.withdraw.unsure")}
      onYes={async () => {
        await api.withdrawHealthData();
        // The health pages in the other tabs close too.
        tellOtherTabs();
        await refresh();
      }}
    >
      <Text className="text-sm">{WITHDRAWING}</Text>
      {mayBeInFamily ? <Text className="text-sm">{WITHDRAWING_ENDS_FAMILIES}</Text> : null}
      {mayEndProposed ? <EndsProposed /> : null}
    </AskFirst>
  );
}

function WithdrawNameAndAge({
  mayEndProposed,
  onWithdrawn,
}: {
  mayEndProposed: boolean;
  onWithdrawn: () => void;
}) {
  const { refresh } = useSession();
  return (
    <AskFirst
      open={t("en", "privacy.withdraw")}
      title={t("en", "privacy.withdraw.title")}
      yes={t("en", "privacy.withdraw.yes")}
      no={t("en", "privacy.withdraw.no")}
      failed={t("en", "privacy.withdraw.unsure")}
      onYes={async () => {
        await api.withdrawNameAndAge();
        onWithdrawn();
        await refresh();
      }}
    >
      <Text className="text-sm">{WITHDRAWING_NAME_AND_AGE}</Text>
      {mayEndProposed ? <EndsProposed /> : null}
    </AskFirst>
  );
}
