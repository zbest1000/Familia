"use client";

import { doseOf, t } from "@familia/copy";
import { isCurrent } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { LoadFailed } from "@/lib/load-failed";
import { RecordMarks } from "@/lib/record-marks";
import { useSession } from "@/lib/session";

import type { CopyKey } from "@familia/copy";
import type { Condition, Medication } from "@familia/domain";

/** The third: whether it is only there with family features. */
const LINKS: [string, CopyKey, "family"?][] = [
  ["/health", "nav.health"],
  ["/vault", "nav.documents"],
  ["/family", "nav.family", "family"],
  ["/inbox", "nav.inbox", "family"],
  ["/packet", "nav.packet"],
  ["/audit", "nav.activity"],
  ["/me/sessions", "sessions.title"],
  ["/me/security", "secondStep.title"],
];

export default function HomePage() {
  const { user: me, familyEnabled, signOut } = useSession();
  const [meds, setMeds] = useState<Medication[] | null>(null);
  const [conditions, setConditions] = useState<Condition[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      const [mList, cList] = await Promise.all([api.listMedications(), api.listConditions()]);
      setMeds(mList);
      setConditions(cList);
    } catch {
      setFailed(true);
    }
  }

  async function onSignout() {
    setSignOutFailed(false);
    if (!(await signOut())) setSignOutFailed(true);
  }

  if (failed) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>{t("en", "nav.home")}</Heading>
        <LoadFailed
          className="mt-6"
          message={t("en", "home.loadFailed")}
          onRetry={() => void load()}
        />
      </main>
    );
  }
  if (!meds || !conditions) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Heading level={1}>{t("en", "nav.home")}</Heading>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </main>
    );
  }

  const links = LINKS.filter(([, , needs]) => !needs || familyEnabled);
  const activeMeds = meds.filter(isCurrent);
  const activeConditions = conditions.filter(isCurrent);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <Heading level={1} className="min-w-0 break-words">
          {t("en", "home.hello", { name: me.firstName })}
        </Heading>
        <button onClick={() => void onSignout()} className="text-xs text-zinc-500 underline">
          {t("en", "action.signOut")}
        </button>
      </div>
      {signOutFailed ? (
        <Text role="alert" emphasis="error" className="mt-1 text-right text-sm">
          {t("en", "auth.signOutFailed")}
        </Text>
      ) : null}
      <Text emphasis="secondary" className="mt-2">
        {t("en", "home.intro")}
      </Text>

      <nav className="mt-6 flex flex-wrap gap-2 text-sm">
        {links.map(([href, name]) => (
          <a
            key={href}
            href={href}
            className="rounded-md border border-zinc-300 px-3 py-1.5 dark:border-zinc-700"
          >
            {t("en", name)}
          </a>
        ))}
      </nav>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <Heading level={3}>{t("en", "home.checkIn")}</Heading>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "home.checkInIntro")}
          </Text>
          <a
            href="/checkin"
            className="mt-3 inline-block rounded-md bg-zinc-900 px-3 py-2 text-sm font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("en", "home.startCheckIn")}
          </a>
        </Card>

        <Card>
          <Heading level={3}>{t("en", "home.medications", { count: activeMeds.length })}</Heading>
          {activeMeds.length === 0 ? (
            <Text emphasis="secondary" className="mt-1">
              {t("en", "home.noMedications")}{" "}
              <a className="underline" href="/health">
                {t("en", "home.add")}
              </a>
            </Text>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {activeMeds.slice(0, 5).map((m) => (
                <li key={m.id} className="break-words">
                  {m.name}
                  {doseOf(m) ? <span className="text-zinc-500"> · {doseOf(m)}</span> : null}
                  <RecordMarks record={m} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <Heading level={3}>
            {t("en", "home.conditions", { count: activeConditions.length })}
          </Heading>
          {activeConditions.length === 0 ? (
            <Text emphasis="secondary" className="mt-1">
              {t("en", "home.noConditions")}{" "}
              <a className="underline" href="/health">
                {t("en", "home.add")}
              </a>
            </Text>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {activeConditions.slice(0, 5).map((c) => (
                <li key={c.id} className="break-words">
                  {c.name}
                  <RecordMarks record={c} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        {familyEnabled ? (
          <Card>
            <Heading level={3}>{t("en", "nav.family")}</Heading>
            <Text emphasis="secondary" className="mt-1">
              {t("en", "home.family")}{" "}
              <a className="underline" href="/family">
                {t("en", "home.openFamily")}
              </a>
            </Text>
          </Card>
        ) : null}
      </div>
    </main>
  );
}
