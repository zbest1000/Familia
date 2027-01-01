"use client";

import { t } from "@familia/copy";
import {
  type BlockedPerson,
  type Family,
  type FamilyPerson,
  isNotFound,
  type ProposedFamily,
} from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode, type Ref } from "react";

import { AlertForm } from "@/lib/alert-form";
import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { BlockedPeople } from "@/lib/blocked-people";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { dateInWords } from "@/lib/details-form";
import { FamilyNews } from "@/lib/family-news";
import { useInOrder } from "@/lib/in-order";
import { LinkList, type LinkListItem } from "@/lib/link-list";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { NewPageLink } from "@/lib/new-page-link";
import { useOnReturn } from "@/lib/on-return";
import { type Note, PrivateNotes } from "@/lib/private-notes";
import { ProposedFamilies } from "@/lib/proposed-families";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";

import type { Route } from "next";

const SHARING: LinkListItem[] = [
  { href: "/family/shared", name: "shared.title", about: "shared.about" },
  { href: "/family/sharing", name: "sharing.title", about: "sharing.about" },
];

type AskedToJoin = Awaited<ReturnType<typeof api.myJoinRequests>>[number];
type Everything = {
  families: Family[];
  /** Whom an alert can go to: everyone in them, once. */
  people: FamilyPerson[];
  asked: AskedToJoin[];
  proposed: ProposedFamily[];
  notes: Note[];
  blocked: BlockedPerson[];
};

async function loadAll(): Promise<Everything> {
  const [families, asked, proposed, notes, blocked] = await Promise.all([
    api.listFamilies(),
    api.myJoinRequests(),
    api.proposedFamilies(),
    api.listNotes(),
    api.listBlocks(),
  ]);
  const everyone = await Promise.all(families.map(({ id }) => peopleOf(id)));
  // Without an age there is a block between the two, and an alert would be refused.
  const reachable = everyone.flat().filter(({ state, age }) => state === "member" && age !== null);
  const people = [...new Map(reachable.map((person) => [person.userId, person])).values()].sort(
    (a, b) => fullName(a).localeCompare(fullName(b), "en"),
  );
  return { families, people, asked, proposed, notes, blocked };
}

async function peopleOf(id: string): Promise<FamilyPerson[]> {
  try {
    return await api.familyPeople(id);
  } catch (err) {
    // It ended since the list was made.
    if (isNotFound(err)) return [];
    throw err;
  }
}

export default function FamiliesPage() {
  const [all, setAll] = useState<Everything | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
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

  /** Why something could not be done, or else what was, and then how things are now. */
  async function onDone(problem: string | null, done: string | null) {
    setError(problem);
    setSaid(done);
    refocus();
    await load();
  }

  if (failed) {
    return (
      <Page>
        <LoadFailed
          className="mt-6"
          message={t("en", "family.loadFailed")}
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

  const { families, people, asked, proposed, notes, blocked } = all;
  return (
    <Page ref={area}>
      <Text emphasis="secondary" className="mt-2">
        {t("en", "family.intro")}
      </Text>
      <Said failed>{error}</Said>
      <Said>{said}</Said>
      <FamilyNews />

      <section aria-labelledby="families" className="mt-6">
        <Heading level={2} id="families" className="!text-xl">
          {t("en", families.length > 0 ? "family.yours" : "family.empty")}
        </Heading>
        <ul className="mt-3 space-y-3">
          {families.map(({ id, name, isCreator, creatorFirstName }) => (
            <li key={id}>
              <Card className="break-words">
                <Link
                  href={`/family/${id}` as Route}
                  className="inline-flex min-h-11 max-w-full items-center font-semibold underline"
                >
                  <span className="min-w-0">{name}</span>
                </Link>
                <Text emphasis="secondary" className="text-sm">
                  {isCreator
                    ? t("en", "family.one.youManage")
                    : t("en", "family.managedBy", { name: creatorFirstName })}
                </Text>
              </Card>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/family/new" className={MAIN_LINK}>
            {t("en", "family.new.title")}
          </Link>
          {/* A new page, because only that one may use the camera. */}
          <NewPageLink href="/join" className={`inline-flex items-center ${SECOND_BUTTON}`}>
            {t("en", "join.title")}
          </NewPageLink>
        </div>
      </section>

      <LinkList items={SHARING} />

      {asked.length > 0 ? (
        <section aria-labelledby="asked" className="mt-8">
          <Heading level={2} id="asked" className="!text-xl">
            {t("en", "family.asked.title")}
          </Heading>
          <ul className="mt-4 space-y-3">
            {asked.map(({ id, familyName: name, expiresAt }) => (
              <li key={id}>
                <Card className="flex flex-col items-start gap-3 break-words [&>*]:max-w-full">
                  <div>
                    <Text>
                      <strong>{name}</strong>
                    </Text>
                    <Text emphasis="secondary" className="text-sm">
                      {t("en", "family.asked.until", { date: dateInWords(expiresAt) })}
                    </Text>
                  </div>
                  <AskFirst
                    open={t("en", "family.asked.cancel")}
                    label={`${t("en", "family.asked.cancel")}: ${name}`}
                    title={t("en", "family.asked.cancel.title")}
                    yes={t("en", "family.asked.cancel")}
                    no={t("en", "family.asked.keep")}
                    failed={t("en", "family.asked.cancelFailed")}
                    onYes={async () => {
                      try {
                        await api.cancelJoinRequest(id);
                      } catch (err) {
                        // Answered just now. The page says how it is.
                        if (!isNotFound(err)) throw err;
                        return void onDone(t("en", "family.requests.ended"), null);
                      }
                      void onDone(null, t("en", "family.asked.cancelled"));
                    }}
                  >
                    <Text className="text-sm">{t("en", "family.asked.cancel.does")}</Text>
                  </AskFirst>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="alerts" className="mt-8">
        <Heading level={2} id="alerts" className="!text-xl">
          {t("en", "family.alerts")}
        </Heading>
        <Card className="mt-4 flex flex-col gap-3">
          <Link href="/inbox" className="inline-flex min-h-11 items-center self-start underline">
            {t("en", "family.inbox")}
          </Link>
          <AlertForm people={people} onChanged={() => void load()} />
        </Card>
      </section>

      {proposed.length > 0 ? (
        <ProposedFamilies families={proposed} onDone={(...what) => void onDone(...what)} />
      ) : null}
      {notes.length > 0 ? (
        <PrivateNotes notes={notes} onDone={(...what) => void onDone(...what)} />
      ) : null}
      <BlockedPeople
        people={blocked}
        onUndone={() => void onDone(null, t("en", "blocked.undo.done"))}
      />
    </Page>
  );
}

function Page({ ref, children }: { ref?: Ref<HTMLElement>; children: ReactNode }) {
  return (
    <main ref={ref} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1}>{t("en", "nav.family")}</Heading>
      {children}
    </main>
  );
}
