"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { MAIN_LINK } from "@/lib/buttons";
import { FamilyNews } from "@/lib/family-news";
import { SetUpCard } from "@/lib/health/set-up-card";
import { LoadFailed } from "@/lib/load-failed";
import { shownName } from "@/lib/names";
import { CALLS } from "@/lib/records/calls";
import {
  listPage,
  partOf,
  RECORD_KINDS,
  type RecordKind,
  type SavedRecord,
} from "@/lib/records/kinds";
import { useSession } from "@/lib/session";

type Lists = Record<RecordKind, SavedRecord[]>;

async function listsOf(): Promise<Lists> {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const listed = RECORD_KINDS.map(async (kind) => [kind, await CALLS[kind].list()] as const);
  return Object.fromEntries(await Promise.all(listed)) as Lists;
}

/**
 * As many as the link says that there are: the current ones, or for visits all that are in the
 * list. "Vaccines (1)" says that someone had one, so one that was not given doesn't count. One of
 * which nobody knows does, or it would be overlooked.
 */
function countOf(kind: RecordKind, lists: Lists): number {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  return lists[kind].filter((record) => {
    const part = partOf(kind, record);
    return kind === "visits" || part === "current" || (kind === "vaccines" && part === "unsure");
  }).length;
}

export default function HomePage() {
  const { user: me, familyEnabled, signOut } = useSession();
  const [lists, setLists] = useState<Lists | null>(null);
  const [failed, setFailed] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => void load(), []);

  async function load() {
    setFailed(false);
    try {
      setLists(await listsOf());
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
          {t("en", "home.hello", { name: shownName(me.firstName) })}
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
        {lists ? <SetUpCard records={lists} /> : null}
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
          ) : lists ? (
            <ul className="mt-1">
              {RECORD_KINDS.map((kind) => (
                <li key={kind}>
                  <Link
                    href={listPage(kind)}
                    className="inline-flex min-h-11 items-center underline"
                  >
                    {t("en", `home.${kind}`, { count: countOf(kind, lists) })}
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
            <FamilyNews />
            <Link href="/family" className="mt-1 inline-flex min-h-11 items-center underline">
              {t("en", "home.openFamily")}
            </Link>
          </Card>
        ) : null}
      </div>
    </main>
  );
}
