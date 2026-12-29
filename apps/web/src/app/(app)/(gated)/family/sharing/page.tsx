"use client";

import { t } from "@familia/copy";
import { type Family, type FamilyPerson, isNotFound } from "@familia/sdk";
import { Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { type ReactNode, type Ref, useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_LINK, SECOND_LINK } from "@/lib/buttons";
import { useInOrder } from "@/lib/in-order";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { useOnReturn } from "@/lib/on-return";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { FamilySharing } from "@/lib/sharing/family-sharing";
import { PersonSharingCard } from "@/lib/sharing/person-sharing";
import { WhoLooked } from "@/lib/sharing/who-looked";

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
  const { area, refocus } = useRefocus<HTMLElement>();

  const ask = useInOrder();
  /** `quietly`: what is shown stays if there is no answer. */
  const load = useCallback(
    async (quietly = false) => {
      const isNewest = ask();
      if (!quietly) setFailed(false);
      try {
        const found = await loadAll();
        if (!isNewest()) return;
        setAll(found);
        setFailed(false);
      } catch {
        if (!quietly) setFailed(true);
      }
    },
    [ask],
  );
  useEffect(() => void load(), [load]);
  useOnReturn(useCallback(() => void load(true), [load]));

  function onDone(done: string | null, problem?: string) {
    setSaid(done);
    setError(problem ?? null);
    refocus();
    // Never what was before: this page must not say that something is over if it isn't.
    void load();
  }

  if (failed) {
    return (
      <Page>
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

      {isSharing ? (
        <div className="mt-4">
          <AskFirst
            open={t("en", "sharing.stop")}
            title={t("en", "sharing.stop.title")}
            yes={t("en", "sharing.stop.yes")}
            no={t("en", "action.cancel")}
            failed={t("en", "sharing.stop.failed")}
            onYes={async () => {
              await api.stopSharing();
              onDone(t("en", "sharing.stop.done"));
            }}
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
                    choice={choices.families.find(({ familyId }) => familyId === family.id)}
                    onDone={onDone}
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
                  <PersonSharingCard person={person} choices={choices} onDone={onDone} />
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
