"use client";

import { t } from "@familia/copy";
import { FAMILY_LIMITS, type NoticeKind, type RelationshipAnswer } from "@familia/domain";
import {
  familyProblem,
  isNotFound,
  type Family,
  type FamilyLink,
  type FamilyPerson,
  type JoinRequest,
} from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useParams } from "next/navigation";
import { type ReactNode, type Ref, useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { MAIN_BUTTON, MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { InviteWithLink } from "@/lib/family-link";
import { useFamilyNews } from "@/lib/family-news";
import { ageInWords, Person } from "@/lib/family-person";
import { FamilyTreeLink } from "@/lib/family-tree";
import { Labelled } from "@/lib/field";
import { useInOrder } from "@/lib/in-order";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { useOnReturn } from "@/lib/on-return";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";
import { Settled } from "@/lib/settled";
import { whyNoFamily } from "@/lib/why-no-family";

type Everything = {
  family: Family;
  people: FamilyPerson[];
  requests: JoinRequest[];
  link: FamilyLink | null;
  /** What people are to this person, by their ID. */
  related: Map<string, RelationshipAnswer>;
  blocked: Set<string>;
};
/** With the IDs of the notices that came before it, so that it shows what they are about. */
type Shown = Everything & { news: string };

/** Null if this person is not in the family, or not any more. */
async function loadFamily(id: string, isSecondTry = false): Promise<Everything | null> {
  const family = (await api.listFamilies()).find((one) => one.id === id);
  if (!family) return null;
  try {
    const [people, requests, link, relationships, blocks] = await Promise.all([
      api.familyPeople(id),
      family.isCreator ? api.joinRequests(id) : [],
      family.isCreator ? linkOf(id) : null,
      api.listRelationships(),
      api.listBlocks(),
    ]);
    const related = new Map(relationships.map((r) => [r.relatedUser.id, r.type]));
    const blocked = new Set(blocks.map(({ userId }) => userId));
    return { family, people, requests, link, related, blocked };
  } catch (err) {
    // It ended, or changed hands, between the two. The list says which.
    if (isNotFound(err) && !isSecondTry) return loadFamily(id, true);
    throw err;
  }
}

async function linkOf(id: string): Promise<FamilyLink | null> {
  try {
    return await api.familyLink(id);
  } catch (err) {
    if (isNotFound(err)) return null;
    throw err;
  }
}

/** The notices that this page answers by itself. Family has the others, to be read one by one. */
const SHOWN_HERE: NoticeKind[] = ["request_waiting", "handover_offered", "joined", "now_creator"];

/** Why something can't be done any more, going by how things are now. */
type Truth = (now: Everything) => string;

const orNotManager =
  (truth: Truth): Truth =>
  (now) =>
    now.family.isCreator ? truth(now) : t("en", "family.one.notManager");

const orHasLeft = ({ userId, firstName: name }: FamilyPerson, truth: Truth): Truth =>
  orNotManager((now) =>
    now.people.some((one) => one.userId === userId && one.state === "member")
      ? truth(now)
      : t("en", "family.remove.hasLeft", { name }),
  );

export default function FamilyPage() {
  const { id } = useParams<{ id: string }>();
  const [all, setAll] = useState<Shown | null>(null);
  const [failed, setFailed] = useState(false);
  /** This person is not in it any more, and why if they did it here. */
  const [gone, setGone] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLElement>();
  const { notices, see } = useFamilyNews();

  const news = notices
    .filter(({ familyId, kind }) => familyId === id && SHOWN_HERE.includes(kind))
    .map((notice) => notice.id)
    .join();
  const known = useRef(news);
  useEffect(() => void (known.current = news), [news]);

  const ask = useInOrder();
  const wasIn = useRef(false);
  /**
   * How things are now, or null if this person is not in the family. Undefined if there was no
   * answer. `quietly`: then what is shown stays.
   */
  const load = useCallback(
    async (quietly = false): Promise<Everything | null | undefined> => {
      const isNewest = ask();
      if (!quietly) setFailed(false);
      const has = known.current;
      try {
        const found = await loadFamily(id);
        if (!isNewest()) return found;
        setFailed(false);
        if (found) {
          setAll({ ...found, news: has });
          setGone(null);
          wasIn.current = true;
        } else {
          const why = t("en", wasIn.current ? "family.one.notAnyMore" : "family.one.gone");
          // If they left or closed it here, the page says that already.
          setGone((said) => said ?? why);
          if (wasIn.current) refocus();
        }
        return found;
      } catch {
        if (!quietly) setFailed(true);
        return undefined;
      }
    },
    [ask, id, refocus],
  );
  useEffect(() => void load(), [load]);
  useOnReturn(useCallback(() => void load(true), [load]));

  // Something is new that the page doesn't show yet. Once it does, and someone can see it, it
  // is not new any more.
  const isShown = all?.news === news && !gone && !failed;
  const isLoaded = all !== null;
  useEffect(() => {
    if (!news || !isLoaded) return;
    if (!isShown) void load(true);
    else if (document.visibilityState === "visible") see(news.split(",")).catch(() => undefined);
  }, [news, isShown, isLoaded, all, load, see]);

  /** What was done, or why not, and then how things are now. */
  async function onDone(done: string | null, problem: string | null = null) {
    setSaid(done);
    setError(problem);
    refocus();
    await load();
  }

  /**
   * The API didn't find what this was about, so the page is out of date. It gets how things are
   * now and says why. If even that has no answer, the question says that it failed.
   */
  async function onMissing(err: unknown, truth: Truth) {
    if (!isNotFound(err)) throw err;
    const now = await load(true);
    if (now === undefined) throw err;
    if (!now) return;
    setSaid(null);
    setError(truth(now));
    refocus();
  }

  function onLeft(why: string) {
    setGone(why);
    refocus();
  }

  if (gone) {
    return (
      <Page ref={area} title={t("en", "family.one.title")}>
        <Said>{gone}</Said>
        <Link href="/family" className={`mt-4 ${MAIN_LINK}`}>
          {t("en", "family.one.back")}
        </Link>
      </Page>
    );
  }
  if (failed) {
    return (
      <Page title={t("en", "family.one.title")}>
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
      <Page title={t("en", "family.one.title")}>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "state.loading")}
        </Text>
      </Page>
    );
  }

  const { family, people, requests, link, related, blocked } = all;
  const members = people.filter(({ state }) => state === "member");
  return (
    <Page ref={area} title={family.name}>
      <Text emphasis="secondary" className="mt-2">
        {family.isCreator
          ? t("en", "family.one.youManage")
          : t("en", "family.managedBy", { name: family.creatorFirstName })}{" "}
        {t("en", "family.one.whatTheySee")}
      </Text>
      <Said>{said}</Said>
      <Said failed>{error}</Said>

      {family.offerId ? (
        <Offer
          key={family.offerId}
          offerId={family.offerId}
          from={family.creatorFirstName}
          onDone={(...what) => void onDone(...what)}
        />
      ) : null}
      {requests.length > 0 ? (
        <Requests
          // A new one when a request goes, because the next one moves to where it was.
          key={requests.map((request) => request.id).join()}
          familyId={id}
          requests={requests}
          onDone={(...what) => void onDone(...what)}
          onMissing={onMissing}
        />
      ) : null}

      <section aria-labelledby="people" className="mt-8">
        <Heading level={2} id="people" className="!text-xl">
          {t("en", "family.people")}
        </Heading>
        <FamilyTreeLink familyId={id} />
        {people.length === 0 ? (
          <Text className="mt-2">{t("en", "family.people.none")}</Text>
        ) : (
          <ul className="mt-4 space-y-3">
            {people.map((person) => (
              <li key={person.userId}>
                <Person
                  person={person}
                  mine={related.get(person.userId) ?? null}
                  isBlocked={blocked.has(person.userId)}
                  onAnswered={() => void load()}
                  onBlocked={() => void onDone(t("en", "block.done", { name: person.firstName }))}
                  onRemove={
                    family.isCreator
                      ? async () => {
                          try {
                            await api.removeFamilyMember(id, person.userId);
                          } catch (err) {
                            const failed = t("en", "family.remove.failed");
                            return onMissing(
                              err,
                              orHasLeft(person, () => failed),
                            );
                          }
                          void onDone(
                            t("en", link ? "family.remove.doneNewLink" : "family.remove.done", {
                              name: person.firstName,
                            }),
                          );
                        }
                      : null
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {family.isCreator ? (
        <InviteWithLink
          familyId={id}
          link={link}
          onChange={(now) => setAll({ ...all, link: now })}
          onMissing={(err, truth) =>
            onMissing(
              err,
              orNotManager((now) => truth(now.link)),
            )
          }
        />
      ) : null}

      <section aria-labelledby="leaving" className="mt-8">
        <Heading level={2} id="leaving" className="!text-xl">
          {t("en", family.isCreator ? "family.manage" : "family.leave.section")}
        </Heading>
        <Card className="mt-4 flex flex-col items-start gap-4 [&>*]:max-w-full">
          {family.isCreator ? (
            <>
              {members.length > 0 ? (
                <>
                  <Text className="text-sm">{t("en", "family.leave.handOverFirst")}</Text>
                  <HandOver
                    familyId={id}
                    asked={members.find(({ userId }) => userId === family.offeredToUserId)}
                    // Someone with a block between them can't take over.
                    people={members.filter(({ age }) => age !== null)}
                    onDone={(...what) => void onDone(...what)}
                    onMissing={onMissing}
                  />
                </>
              ) : null}
              <AskFirst
                open={t("en", "family.close")}
                title={t("en", "family.close.title", { name: family.name })}
                yes={t("en", "family.close.yes")}
                no={t("en", "action.cancel")}
                failed={t("en", "family.close.failed")}
                onYes={async () => {
                  try {
                    await api.closeFamily(id);
                  } catch (err) {
                    return onMissing(
                      err,
                      orNotManager(() => t("en", "family.close.failed")),
                    );
                  }
                  onLeft(t("en", "family.close.done"));
                }}
              >
                <Text className="text-sm">{t("en", "family.close.does")}</Text>
              </AskFirst>
            </>
          ) : (
            <AskFirst
              open={t("en", "family.leave")}
              title={t("en", "family.leave.title", { name: family.name })}
              yes={t("en", "family.leave.yes")}
              no={t("en", "family.leave.no")}
              failed={t("en", "family.leave.failed")}
              onYes={async () => {
                try {
                  await api.leaveFamily(id);
                } catch (err) {
                  // They manage it since a moment ago.
                  if (await familyProblem(err)) return whyNoFamily(err, "");
                  await onMissing(err, () => t("en", "family.leave.failed"));
                  return null;
                }
                onLeft(t("en", "family.leave.done"));
                return null;
              }}
            >
              <Text className="text-sm">
                {t("en", "family.leave.does", { days: FAMILY_LIMITS.leftDays })}
              </Text>
            </AskFirst>
          )}
        </Card>
      </section>
    </Page>
  );
}

function Page({
  ref,
  title,
  children,
}: {
  ref?: Ref<HTMLElement>;
  title: string;
  children: ReactNode;
}) {
  return (
    <main ref={ref} className="mx-auto max-w-3xl px-4 py-8">
      <Heading level={1} className="break-words">
        {title}
      </Heading>
      {children}
    </main>
  );
}

/** What was done, or else why not. */
type OnDone = (done: string | null, problem?: string | null) => void;

/** The API didn't find what they wanted to change. */
type OnMissing = (err: unknown, truth: Truth) => Promise<void>;

/** People who asked to join, for whoever manages the family. */
function Requests({
  familyId,
  requests,
  onDone,
  onMissing,
}: {
  familyId: string;
  requests: JoinRequest[];
  onDone: OnDone;
  onMissing: OnMissing;
}) {
  const [busy, setBusy] = useState(false);

  async function answer({ id, firstName: name }: JoinRequest, approve: boolean) {
    setBusy(true);
    try {
      await api.answerJoinRequest(familyId, id, approve);
      onDone(t("en", approve ? "family.requests.approved" : "family.requests.declined", { name }));
    } catch (err) {
      const failed = t("en", "family.requests.failed");
      const isMissing = isNotFound(err) && !(await familyProblem(err));
      const ended = orNotManager(() => t("en", "family.requests.ended"));
      if (isMissing) await onMissing(err, ended).catch(() => onDone(null, failed));
      else onDone(null, await whyNoFamily(err, failed));
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="requests" className="mt-8">
      <Heading level={2} id="requests" className="!text-xl">
        {t("en", "family.requests.title")}
      </Heading>
      <Text className="mt-2">{t("en", "family.requests.intro")}</Text>
      <Settled>
        <ul className="mt-4 space-y-3">
          {requests.map((request) => (
            <li key={request.id}>
              <Card className="break-words">
                <Text>
                  <strong>{fullName(request)}</strong>
                </Text>
                {request.age === null ? null : (
                  <Text emphasis="secondary" className="text-sm">
                    {ageInWords(request.age)}
                  </Text>
                )}
                {request.iBlockedThem ? (
                  <Text className="mt-1 text-sm font-semibold">
                    {t("en", "family.requests.youBlocked")}
                  </Text>
                ) : null}
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void answer(request, true)}
                    aria-label={`${t("en", "family.requests.approve")}: ${fullName(request)}`}
                    className={MAIN_BUTTON}
                  >
                    {t("en", "family.requests.approve")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void answer(request, false)}
                    aria-label={`${t("en", "family.requests.decline")}: ${fullName(request)}`}
                    className={SECOND_BUTTON}
                  >
                    {t("en", "family.requests.decline")}
                  </button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </Settled>
    </section>
  );
}

/** Whoever manages the family asks this person to take over. */
function Offer({ offerId, from, onDone }: { offerId: string; from: string; onDone: OnDone }) {
  const [busy, setBusy] = useState(false);

  async function answer(accept: boolean) {
    setBusy(true);
    try {
      await api.answerFamilyOffer(offerId, accept);
      onDone(t("en", accept ? "family.offer.accepted" : "family.offer.declined"));
    } catch (err) {
      const isOver = isNotFound(err) || (await familyProblem(err));
      const failed = t("en", isOver ? "family.offer.ended" : "family.offer.failed");
      onDone(null, isOver ? failed : await whyNoFamily(err, failed));
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="offer" className="mt-6">
      <Card>
        <Heading level={2} id="offer" className="!text-xl">
          {t("en", "family.offer.title", { name: from })}
        </Heading>
        <Text className="mt-2">{t("en", "family.offer.does")}</Text>
        <Settled className="mt-3 flex flex-wrap items-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer(true)}
            className={MAIN_BUTTON}
          >
            {t("en", "family.offer.accept")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void answer(false)}
            className={SECOND_BUTTON}
          >
            {t("en", "family.offer.decline")}
          </button>
        </Settled>
      </Card>
    </section>
  );
}

function HandOver({
  familyId,
  asked,
  people: all,
  onDone,
  onMissing,
}: {
  familyId: string;
  /** Who can take over now, and hasn't answered. */
  asked: FamilyPerson | undefined;
  people: FamilyPerson[];
  onDone: OnDone;
  onMissing: OnMissing;
}) {
  const [chosen, setChosen] = useState("");
  const people = all.filter(({ userId }) => userId !== asked?.userId);
  const person = people.find(({ userId }) => userId === chosen);
  const waiting = asked ? (
    <>
      <Text className="text-sm font-semibold">
        {t("en", "family.handOver.waiting", { name: asked.firstName })}
      </Text>
      <AskFirst
        key={`back ${asked.userId}`}
        open={t("en", "family.takeBack")}
        title={t("en", "family.takeBack.title", { name: asked.firstName })}
        yes={t("en", "family.takeBack")}
        no={t("en", "action.cancel")}
        failed={t("en", "family.takeBack.failed")}
        onYes={async () => {
          try {
            await api.takeBackFamilyOffer(familyId);
          } catch (err) {
            return onMissing(
              err,
              orNotManager(() => t("en", "family.takeBack.failed")),
            );
          }
          onDone(t("en", "family.takeBack.done", { name: asked.firstName }));
        }}
      >
        <Text className="text-sm">
          {t("en", "family.takeBack.does", { name: asked.firstName })}
        </Text>
      </AskFirst>
    </>
  ) : null;
  const column = "flex w-full flex-col items-start gap-3 [&>*]:max-w-full";
  if (people.length === 0) return waiting && <div className={column}>{waiting}</div>;
  return (
    <div className={column}>
      {waiting}
      {asked ? (
        // The API ends the first offer when there is another.
        <Text className="text-sm">
          {t("en", "family.handOver.instead", { name: asked.firstName })}
        </Text>
      ) : null}
      <div className="w-full">
        <Labelled id="hand-over" label={t("en", "family.handOver.who")} problem={null}>
          {(box) => (
            <select {...box} value={chosen} onChange={(e) => setChosen(e.target.value)}>
              <option value="">{t("en", "family.choose")}</option>
              {people.map((one) => (
                <option key={one.userId} value={one.userId}>
                  {fullName(one)}
                </option>
              ))}
            </select>
          )}
        </Labelled>
      </div>
      {person ? (
        <AskFirst
          key={person.userId}
          open={t("en", "family.handOver")}
          title={t("en", "family.handOver.title", { name: person.firstName })}
          yes={t("en", "family.handOver.yes")}
          no={t("en", "action.cancel")}
          failed={t("en", "family.handOver.failed")}
          onYes={async () => {
            try {
              await api.offerFamily(familyId, person.userId);
            } catch (err) {
              return onMissing(
                err,
                orHasLeft(person, () => t("en", "family.handOver.failed")),
              );
            }
            setChosen("");
            onDone(t("en", "family.handOver.done", { name: person.firstName }));
          }}
        >
          <Text className="text-sm">
            {t("en", "family.handOver.does", { name: person.firstName })}
          </Text>
        </AskFirst>
      ) : null}
    </div>
  );
}
