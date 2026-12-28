"use client";

import { t } from "@familia/copy";
import { isSensitive } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { FamilyNews } from "@/lib/family-news";
import { Folders } from "@/lib/folders";
import { SetUpCard } from "@/lib/health/set-up-card";
import { STATEMENT_OF } from "@/lib/health/use-health";
import { LoadFailed } from "@/lib/load-failed";
import { shownName } from "@/lib/names";
import { CALLS } from "@/lib/records/calls";
import { visitInWords } from "@/lib/records/dates";
import {
  label,
  listPage,
  nextVisit,
  partOf,
  RECORD_KINDS,
  type RecordKind,
  recordPage,
  type SavedRecord,
} from "@/lib/records/kinds";
import { nameOf } from "@/lib/records/show";
import { useSession } from "@/lib/session";

import type { HealthProfile } from "@familia/domain";

type Lists = Record<RecordKind, SavedRecord[]>;

async function listsOf(): Promise<Lists> {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const listed = RECORD_KINDS.map(async (kind) => [kind, await CALLS[kind].list()] as const);
  return Object.fromEntries(await Promise.all(listed)) as Lists;
}

/** What is in one list, in a few words. Never a number that could be taken for "I have none". */
function noteOf(kind: RecordKind, lists: Lists, profile: HealthProfile | null): string {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const records = lists[kind];
  if (records.length === 0) {
    const statement = kind !== "vaccines" && kind !== "visits" ? STATEMENT_OF[kind] : null;
    // eslint-disable-next-line security/detect-object-injection -- one of our own names
    const isNone = statement && profile?.answers[statement]?.state === "answered";
    return t("en", isNone ? "home.noneKnown" : "home.nothingYet");
  }
  const current = records.filter((record) => partOf(kind, record) === "current").length;
  if (kind === "vaccines") {
    const notGiven = records.filter((record) => partOf(kind, record) === "past").length;
    // As one on the list, it would look as if they had had it.
    return notGiven === records.length
      ? t("en", "home.notGiven", { count: notGiven })
      : t("en", "home.listed", { count: records.length - notGiven });
  }
  if (kind === "visits" && current === 0) {
    return t("en", "home.listed", { count: records.length });
  }
  if (kind === "visits") return t("en", "home.comingUp", { count: current });
  return current === 0 ? t("en", "home.noneNow") : t("en", "home.current", { count: current });
}

export default function HomePage() {
  const { user: me, familyEnabled, signOut } = useSession();
  const [lists, setLists] = useState<Lists | null>(null);
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  useEffect(() => {
    void load();
    // Me always has the questions, so if this can't be loaded, nothing is said.
    api.getHealthProfile().then(setProfile, () => undefined);
  }, []);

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

  const visit = lists && nextVisit(lists.visits);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Heading level={1} className="min-w-0 break-words">
          {t("en", "home.hello", { name: shownName(me.firstName) })}
        </Heading>
        <button
          onClick={() => void onSignout()}
          className="min-h-11 text-sm text-ink-600 underline"
        >
          {t("en", "action.signOut")}
        </button>
      </div>
      {signOutFailed ? (
        <Text role="alert" emphasis="error" className="mt-1 text-right text-sm">
          {t("en", "auth.signOutFailed")}
        </Text>
      ) : null}
      <Text emphasis="secondary" className="mt-1">
        {t("en", "home.intro")}
      </Text>

      <div className="mt-6 space-y-4">
        {lists && profile ? (
          <SetUpCard records={lists} profile={profile} onChange={setProfile} />
        ) : null}
        {visit ? <NextVisit visit={visit} /> : null}
        <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="min-w-0">
            <Heading level={2} className="!text-xl">
              {t("en", "home.checkIn")}
            </Heading>
            <Text emphasis="secondary">{t("en", "home.checkInIntro")}</Text>
          </div>
          <Link href="/checkin" className={MAIN_LINK}>
            {t("en", "home.startCheckIn")}
          </Link>
        </Card>
      </div>

      <section aria-labelledby="my-health" className="mt-8">
        <Heading level={2} id="my-health">
          {t("en", "home.myHealth")}
        </Heading>
        {failed ? (
          <LoadFailed
            className="mt-3"
            message={t("en", "home.loadFailed")}
            onRetry={() => void load()}
          />
        ) : null}
        <Folders
          className="mt-3"
          items={RECORD_KINDS.map((kind) => ({
            kind,
            name: label(kind, "title"),
            href: listPage(kind),
            note: failed
              ? undefined
              : lists
                ? noteOf(kind, lists, profile)
                : t("en", "state.loading"),
          }))}
        />
      </section>

      {familyEnabled ? (
        <section aria-labelledby="my-family" className="mt-8">
          <Heading level={2} id="my-family">
            {t("en", "nav.family")}
          </Heading>
          <Card className="mt-3">
            <Text>{t("en", "home.family")}</Text>
            <FamilyNews />
            <Link href="/family" className={`mt-3 ${SECOND_LINK}`}>
              {t("en", "home.openFamily")}
            </Link>
          </Card>
        </section>
      ) : null}
    </main>
  );
}

/** Of a sensitive one, only that there is one: others can see this page. */
function NextVisit({ visit }: { visit: NonNullable<ReturnType<typeof nextVisit>> }) {
  const { locale } = useDates();
  const { record, start } = visit;
  return (
    <Card>
      <Heading level={2} className="!text-xl">
        {t("en", "home.nextVisit")}
      </Heading>
      {isSensitive(record) ? (
        <Text className="mt-1">{t("en", "home.nextVisit.sensitive")}</Text>
      ) : (
        <Text className="mt-1">
          <span className="block font-semibold">{nameOf("visits", record)}</span>
          {visitInWords(locale, start)}
        </Text>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        <Link href="/packet" className={SECOND_LINK}>
          {t("en", "home.nextVisit.packet")}
        </Link>
        <Link
          href={recordPage("visits", record.id)}
          className="inline-flex min-h-11 items-center underline"
        >
          {t("en", "home.nextVisit.open")}
        </Link>
      </div>
    </Card>
  );
}
