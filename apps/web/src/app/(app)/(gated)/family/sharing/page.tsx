"use client";

import { t } from "@familia/copy";
import { type Family, type FamilyPerson, isNotFound } from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, type Ref, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK, SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { useInOrder } from "@/lib/in-order";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { useOnReturn } from "@/lib/on-return";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { FamilySharing } from "@/lib/sharing/family-sharing";
import { PersonSharingCard } from "@/lib/sharing/person-sharing";
import { WhoLooked } from "@/lib/sharing/who-looked";
import { whyNotSurelySaved } from "@/lib/why-failed";

import type { SharingChoices, SharingView } from "@familia/domain";

type Everything = {
  families: (Family & { members: FamilyPerson[] })[];
  /** Everyone in them, once. */
  people: FamilyPerson[];
  choices: SharingChoices;
  views: SharingView[];
};

/** The others in a family. Without an age there is a block, and nothing can be shared. */
async function membersOf(id: string): Promise<FamilyPerson[]> {
  try {
    const people = await api.familyPeople(id);
    return people.filter(({ state, age }) => state === "member" && age !== null);
  } catch (err) {
    // It ended since the list was made.
    if (isNotFound(err)) return [];
    throw err;
  }
}

async function loadAll(): Promise<Everything> {
  const [families, choices, views] = await Promise.all([
    api.listFamilies(),
    api.sharingChoices(),
    api.sharingViews(),
  ]);
  const withMembers = await Promise.all(
    families.map(async (family) => ({ ...family, members: await membersOf(family.id) })),
  );
  const everyone = withMembers.flatMap(({ members }) => members);
  const people = [...new Map(everyone.map((person) => [person.userId, person])).values()].sort(
    (a, b) => fullName(a).localeCompare(fullName(b), "en"),
  );
  return { families: withMembers, people, choices, views };
}

export default function SharingPage() {
  const [all, setAll] = useState<Everything | null>(null);
  const [failed, setFailed] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The answer to a change was lost, and the change may still arrive. */
  const [unsure, setUnsure] = useState(false);
  const { area, refocus } = useRefocus<HTMLElement>();

  /**
   * Something may have changed since the choices were loaded. No form opens until they are here
   * again: it would start from the old ones, and could share what was just taken back.
   */
  const [isOld, setIsOld] = useState(false);
  const changes = useRef(0);
  const ask = useInOrder();
  /** `quietly`: what is shown stays if there is no answer. */
  const load = useCallback(
    async (quietly = false) => {
      const isNewest = ask();
      if (!quietly) {
        changes.current += 1;
        setIsOld(true);
        setFailed(false);
      }
      const asked = changes.current;
      /** An answer from before the last change says nothing about it. */
      const isCurrent = () => asked === changes.current;
      try {
        const found = await loadAll();
        if (!isNewest()) return;
        setAll(found);
        if (!isCurrent()) return;
        setIsOld(false);
        setFailed(false);
      } catch {
        if (!quietly && isCurrent()) setFailed(true);
      }
    },
    [ask],
  );
  useEffect(() => void load(), [load]);
  useOnReturn(useCallback(() => void load(true), [load]));

  function onDone(done: string | null, problem?: string) {
    setSaid(done);
    setError(problem ?? null);
    setUnsure(false);
    refocus();
    // Never what was before: this page must not say that something is over if it isn't.
    void load();
  }

  function onUnsure(why?: string) {
    setSaid(null);
    if (why) {
      setError(why);
      setUnsure(true);
      refocus();
    }
    void load();
  }

  /** The page says what came of it, because the question is gone once nothing is shared. */
  async function stop(): Promise<string | null> {
    const wasOnline = navigator.onLine;
    try {
      await api.stopSharing();
      onDone(t("en", "sharing.stop.done"));
    } catch (err) {
      const [failed, lost] = [t("en", "sharing.stop.failed"), t("en", "sharing.stop.unsure")];
      const why = whyNotSurelySaved(err, { wasOnline, failed, unsure: lost });
      if (why !== lost) return why;
      onUnsure(why);
    }
    return null;
  }

  if (failed) {
    return (
      <Page ref={area}>
        <Said failed>{error}</Said>
        <LoadFailed
          className="mt-6"
          message={t("en", "sharing.loadFailed")}
          onRetry={() => void load()}
        />
      </Page>
    );
  }
  if (!all) {
    return (
      <Page>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  const { families, people, choices, views } = all;
  const isSharing = choices.families.length + choices.people.length > 0;
  return (
    <Page ref={area}>
      <Text className="mt-2">{t("en", "sharing.intro")}</Text>
      <Text emphasis="secondary" className="mt-2 text-sm">
        {t("en", "sharing.takeBack")} {t("en", "sharing.never")}
      </Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>
      {unsure ? (
        <button type="button" onClick={() => void load()} className={`mt-3 ${SECOND_BUTTON}`}>
          {t("en", "sharing.lookAgain")}
        </button>
      ) : null}

      {isSharing ? (
        <div className="mt-4">
          <AskFirst
            open={t("en", "sharing.stop")}
            title={t("en", "sharing.stop.title")}
            yes={t("en", "sharing.stop.yes")}
            no={t("en", "action.cancel")}
            failed={t("en", "sharing.stop.failed")}
            onYes={stop}
          >
            <Text className="text-sm">{t("en", "sharing.stop.does")}</Text>
          </AskFirst>
        </div>
      ) : null}

      {families.length === 0 ? (
        <div className="mt-6">
          <Text>{t("en", "sharing.noFamily")}</Text>
          <Link href="/family" className={`mt-3 ${MAIN_LINK}`}>
            {t("en", "sharing.toFamily")}
          </Link>
        </div>
      ) : (
        <>
          <section aria-labelledby="everyone" className="mt-8">
            <Heading level={2} id="everyone" className="!text-xl">
              {t("en", "sharing.families")}
            </Heading>
            <ul className="mt-4 space-y-3">
              {families.map((family) => (
                <li key={family.id}>
                  <FamilySharing
                    family={family}
                    members={family.members}
                    isOld={isOld}
                    choice={choices.families.find(({ familyId }) => familyId === family.id)}
                    onDone={onDone}
                    onUnsure={onUnsure}
                  />
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="one-person" className="mt-8">
            <Heading level={2} id="one-person" className="!text-xl">
              {t("en", "sharing.people")}
            </Heading>
            <Text emphasis="secondary" className="mt-1 text-sm">
              {t("en", people.length > 0 ? "sharing.people.about" : "sharing.people.none")}
            </Text>
            <ul className="mt-4 space-y-3">
              {people.map((person) => (
                <li key={person.userId}>
                  <PersonSharingCard
                    person={person}
                    choices={choices}
                    isOld={isOld}
                    onDone={onDone}
                    onUnsure={onUnsure}
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      <WhoLooked views={views} />
      <Link href="/family/shared" className={`mt-8 ${SECOND_LINK}`}>
        {t("en", "shared.title")}
      </Link>
    </Page>
  );
}

function Page({ ref, children }: { ref?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main ref={ref} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "sharing.title")}</Heading>
      {children}
    </main>
  );
}
