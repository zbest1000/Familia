"use client";

import { t } from "@familia/copy";
import { isCurrent } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK } from "@/lib/buttons";
import { FamilyNews } from "@/lib/family-news";
import { LoadFailed } from "@/lib/load-failed";
import { useSession } from "@/lib/session";

import type { Family } from "@familia/sdk";

/** How many records are current. */
type Counts = { conditions: number; medications: number };

/** What is new in their families. Nothing if it can't be loaded: the Family page says so. */
function News() {
  const [families, setFamilies] = useState<Family[] | null>(null);
  useEffect(() => {
    api.listFamilies().then(setFamilies, () => undefined);
  }, []);
  return families ? <FamilyNews families={families} /> : null;
}

export default function HomePage() {
  const { user: me, familyEnabled, signOut } = useSession();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      const [medications, conditions] = await Promise.all([
        api.listMedications(),
        api.listConditions(),
      ]);
      setCounts({
        conditions: conditions.filter(isCurrent).length,
        medications: medications.filter(isCurrent).length,
      });
    } catch {
      setFailed(true);
    }
  }

  async function onSignout() {
    setSignOutFailed(false);
    if (!(await signOut())) setSignOutFailed(true);
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Heading level={1} className="min-w-0 break-words">
          {t("en", "home.hello", { name: me.firstName })}
        </Heading>
        <button
          onClick={() => void onSignout()}
          className="min-h-11 text-sm text-zinc-600 underline"
        >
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

      <div className="mt-6 space-y-4">
        <Card>
          <Heading level={2} className="!text-xl">
            {t("en", "home.checkIn")}
          </Heading>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "home.checkInIntro")}
          </Text>
          <Link href="/checkin" className={`mt-3 ${MAIN_LINK}`}>
            {t("en", "home.startCheckIn")}
          </Link>
        </Card>

        <Card>
          <Heading level={2} className="!text-xl">
            {t("en", "home.myHealth")}
          </Heading>
          {failed ? (
            <LoadFailed
              className="mt-3"
              message={t("en", "home.loadFailed")}
              onRetry={() => void load()}
            />
          ) : counts ? (
            <ul className="mt-1">
              {(["conditions", "medications"] as const).map((kind) => (
                <li key={kind}>
                  <Link href="/health" className="inline-flex min-h-11 items-center underline">
                    {/* eslint-disable-next-line security/detect-object-injection -- one of two names */}
                    {t("en", `home.${kind}`, { count: counts[kind] })}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Text emphasis="secondary" className="mt-1">
              {t("en", "state.loading")}
            </Text>
          )}
        </Card>

        {familyEnabled ? (
          <Card>
            <Heading level={2} className="!text-xl">
              {t("en", "nav.family")}
            </Heading>
            <Text emphasis="secondary" className="mt-1">
              {t("en", "home.family")}
            </Text>
            <News />
            <Link href="/family" className="mt-1 inline-flex min-h-11 items-center underline">
              {t("en", "home.openFamily")}
            </Link>
          </Card>
        ) : null}
      </div>
    </main>
  );
}
