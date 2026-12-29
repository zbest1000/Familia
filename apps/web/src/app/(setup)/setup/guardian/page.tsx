"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { FocusedTitle } from "@/lib/focused-title";
import { LoadFailed } from "@/lib/load-failed";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { useSession } from "@/lib/session";
import { SignOutButton } from "@/lib/sign-out-button";
import { SupportLink } from "@/lib/support";
import { InviteGuardian } from "@/lib/teen/invite";
import { GuardianNotices } from "@/lib/teen/news";

import type { GuardianInvite, Guardians } from "@familia/sdk";

/** As in lib/session.tsx. */
const OPEN_PAGES = [
  ["/me/privacy", "privacy.title"],
  ["/me/security", "secondStep.title"],
  ["/me/sessions", "sessions.title"],
] as const;

type Loaded = { link: GuardianInvite | null; notices: Guardians["notices"] };

/** Nobody has confirmed this teen's account. RequireSession leads on as soon as someone has. */
export default function WaitForGuardianPage() {
  const { user, familyEnabled, refresh, signOut } = useSession();
  // Nobody is in a family without it.
  const mayBeInFamily =
    familyEnabled &&
    user.consents.some(({ kind, withdrawnAt }) => kind === "family_name_age" && !withdrawnAt);
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [link, { notices }] = await Promise.all([api.guardianLink(), api.guardians()]);
      // That someone confirmed it once is not news for an account that is paused.
      setData({ link, notices: notices.filter(({ kind }) => kind !== "confirmed") });
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function onCheck() {
    setBusy(true);
    setSaid(null);
    await refresh();
    // Still here, so it is as it was.
    setSaid(t("en", "teen.wait.notYet"));
    setBusy(false);
    refocus();
  }

  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <FocusedTitle>{t("en", "teen.wait.title")}</FocusedTitle>
      {data ? (
        <GuardianNotices notices={data.notices} onSeen={() => setData({ ...data, notices: [] })} />
      ) : null}
      <Text className="mt-4">{t("en", "teen.wait.why")}</Text>
      <Text className="mt-3">{t("en", "teen.wait.kept")}</Text>
      {mayBeInFamily ? <Text className="mt-3">{t("en", "teen.wait.families")}</Text> : null}

      {data ? (
        <InviteGuardian link={data.link} onChange={(link) => setData({ ...data, link })} />
      ) : failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "teen.wait.loadFailed")}
          onRetry={() => void load()}
        />
      ) : (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      )}
      <div ref={area} className="mt-6">
        <button
          type="button"
          disabled={busy}
          onClick={() => void onCheck()}
          className={SECOND_BUTTON}
        >
          {t("en", "teen.wait.check")}
        </button>
        <Said className="mt-2">{said}</Said>
      </div>

      <Card className="mt-8 space-y-2">
        <Heading level={2} className="!text-xl">
          {t("en", "teen.wait.sees")}
        </Heading>
        <Text>{t("en", "teen.wait.sees.list")}</Text>
        <Text>{t("en", "teen.wait.sees.not")}</Text>
        <Text>{t("en", "teen.wait.sees.end")}</Text>
        <Text emphasis="secondary" className="text-sm">
          {t("en", "teen.notReviewed")}
        </Text>
      </Card>
      <Card className="mt-6 flex flex-col items-start">
        <Heading level={2} className="!text-xl">
          {t("en", "teen.wait.yours")}
        </Heading>
        <Text className="mt-2">{t("en", "teen.wait.yours.list")}</Text>
        {OPEN_PAGES.map(([href, name]) => (
          <Link key={href} href={href} className="inline-flex min-h-11 items-center underline">
            {t("en", name)}
          </Link>
        ))}
      </Card>
      <div className="mt-8 flex flex-col items-start gap-6">
        <div className="max-w-full space-y-1">
          <Heading level={2} className="!text-xl">
            {t("en", "support.title")}
          </Heading>
          <SupportLink />
        </div>
        <SignOutButton signOut={signOut} />
      </div>
    </main>
  );
}
