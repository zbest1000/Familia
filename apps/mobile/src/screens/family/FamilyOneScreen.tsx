import { t } from "@familia/copy";
import { FAMILY_LIMITS } from "@familia/domain";
import { familyProblem, isNotFound, type FamilyPerson, type JoinRequest } from "@familia/sdk";
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { api } from "../../lib/api";
import {
  ageInWords,
  fullName,
  orNotManager,
  Told,
  useFamily,
  whyNoFamily,
  whyOf,
  type OneFamily,
  type Truth,
} from "../../lib/family/family";
import { sayNext } from "../../lib/say-next";
import { useGo } from "../../navigation/go";
import {
  Button,
  Buttons,
  Card,
  Fold,
  Heading,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  WhenLoaded,
} from "../../ui";
import { AskFirst } from "../me/parts";

import { InviteWithLink } from "./InviteWithLink";
import { Gone, OnlyWithFamilies, styles, WordHere, type Word } from "./parts";

import type { ScreenProps } from "../../features/types";

type Params = {
  id: string;
  /** It was created just now. `isLinked`: and has a link. */
  isNew?: boolean;
  isLinked?: boolean;
};

/** One of their families: who is in it, and for whoever manages it, all that they can do with it. */
export const FamilyOneScreen = ({ route: { params } }: ScreenProps<Params>) => (
  <OnlyWithFamilies>
    <One key={params.id} {...params} />
  </OnlyWithFamilies>
);

/** What the page says first. Of a link that failed only if there is none. */
const firstWord = ({ isNew, isLinked }: Params): Word | null =>
  isNew
    ? {
        done: t("en", "left.family.created"),
        problem: isLinked ? null : t("en", "family.link.makeFailed"),
        count: 0,
      }
    : null;

type OnDone = (said: Omit<Word, "count">) => Promise<void>;

function One(params: Params) {
  const { id } = params;
  const { loaded, wasIn, whyMissing } = useFamily(id);
  const { refresh, data } = loaded;
  const [word, setWord] = useState<Word | null>(() => firstWord(params));
  useSeen(data?.all ?? null);

  /** What was done, or why not, and then how things are now. */
  async function onDone(said: Omit<Word, "count">) {
    setWord((last) => ({ ...said, count: (last?.count ?? 0) + 1 }));
    await refresh();
  }

  if (data && !data.all) {
    return <Gone why={t("en", wasIn() ? "family.one.notAnyMore" : "family.one.gone")} />;
  }
  const family = data?.all?.family;
  return (
    <Screen
      title={family?.name}
      intro={
        family &&
        `${
          family.isCreator
            ? t("en", "family.one.youManage")
            : t("en", "family.managedBy", { name: family.creatorFirstName })
        } ${t("en", "family.one.whatTheySee")}`
      }
      refresh={refresh}
      parts
    >
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {({ all }) => all && <Inside {...{ all, onDone, whyMissing }} />}
      </WhenLoaded>
    </Screen>
  );
}

/** What was new about the family is not any more, once someone can see its page. */
function useSeen(all: OneFamily | null): void {
  const isFocused = useIsFocused();
  const marked = useRef(new Set<string>());
  useEffect(() => {
    if (!all || !isFocused || AppState.currentState !== "active") return;
    for (const id of all.news.filter((one) => !marked.current.has(one))) {
      marked.current.add(id);
      // If it fails, the next visit tries again.
      void api.markNoticeSeen(id).catch(() => marked.current.delete(id));
    }
  }, [all, isFocused]);
}

type Given = {
  all: OneFamily;
  onDone: OnDone;
  whyMissing: (err: unknown, truth: Truth) => Promise<string | null>;
};

function Inside({ all, onDone, whyMissing }: Given) {
  const { family, people, requests, link } = all;
  const { id, isCreator, offerId } = family;
  const list = <People familyId={id} people={people} />;
  // Until someone is there, the next step is to invite them.
  const isFirst = !people.some(({ state }) => state === "member");
  return (
    <>
      {offerId ? <Offer offerId={offerId} from={family.creatorFirstName} onDone={onDone} /> : null}
      {requests.length > 0 ? (
        <Requests familyId={id} {...{ requests, onDone, whyMissing }} />
      ) : null}
      {isCreator && isFirst ? null : list}
      {isCreator ? (
        <InviteWithLink familyId={id} isMain={!offerId} {...{ link, onDone, whyMissing }} />
      ) : null}
      {isCreator && isFirst ? list : null}
      {isCreator ? <Manage {...{ all, onDone, whyMissing }} /> : <Leave {...{ all, whyMissing }} />}
    </>
  );
}

/** Whoever manages it asks this person to take over. */
function Offer({ offerId, from, onDone }: { offerId: string; from: string; onDone: OnDone }) {
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  async function answer(accept: boolean) {
    setBusy(accept ? "yes" : "no");
    try {
      await api.answerFamilyOffer(offerId, accept);
      await onDone({ done: t("en", accept ? "family.offer.accepted" : "family.offer.declined") });
    } catch (err) {
      const isOver = isNotFound(err) || (await familyProblem(err)) !== null;
      await onDone({
        problem: isOver
          ? t("en", "family.offer.ended")
          : await whyNoFamily(err, t("en", "family.offer.failed")),
      });
    }
    setBusy(null);
  }
  return (
    <Card style={styles.part}>
      <Heading>{t("en", "family.offer.title", { name: from })}</Heading>
      <Text>{t("en", "family.offer.does")}</Text>
      <Buttons>
        <Button
          label={t("en", "family.offer.accept")}
          busy={busy === "yes"}
          disabled={busy !== null}
          onPress={() => void answer(true)}
        />
        <Button
          look="second"
          label={t("en", "family.offer.decline")}
          busy={busy === "no"}
          disabled={busy !== null}
          onPress={() => void answer(false)}
        />
      </Buttons>
    </Card>
  );
}

function Requests({
  familyId,
  requests,
  onDone,
  whyMissing,
}: Omit<Given, "all"> & { familyId: string; requests: JoinRequest[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  async function answer({ id, firstName: name }: JoinRequest, approve: boolean) {
    setBusy(id);
    try {
      await api.answerJoinRequest(familyId, id, approve);
      await onDone({
        done: t("en", approve ? "family.requests.approved" : "family.requests.declined", { name }),
      });
    } catch (err) {
      const failed = t("en", "family.requests.failed");
      // Taken back, run out, or answered on another device.
      const ended = orNotManager(() => t("en", "family.requests.ended"));
      await onDone({
        problem: await whyMissing(err, ended).catch(() => whyNoFamily(err, failed)),
      });
    }
    setBusy(null);
  }
  return (
    <Part title={t("en", "family.requests.title")}>
      <Text>{t("en", "family.requests.intro")}</Text>
      {requests.map((request) => {
        const { firstName: name } = request;
        const who = fullName(request);
        const label = (key: "approve" | "decline") => t("en", `family.requests.${key}`);
        return (
          <Card key={request.id} style={styles.part}>
            <Heading level={3}>{who}</Heading>
            {request.age === null ? null : (
              <Text emphasis="secondary">{ageInWords(request.age)}</Text>
            )}
            {request.iBlockedThem ? <Text>{t("en", "family.requests.youBlocked")}</Text> : null}
            <Buttons>
              <Button
                look="second"
                label={label("approve")}
                accessibilityLabel={`${label("approve")}: ${who}`}
                busy={busy === request.id}
                disabled={busy !== null}
                onPress={() => void answer(request, true)}
              />
              {/* They are told, and the same link doesn't let them ask again. So not by one press. */}
              <AskFirst
                opener="quiet"
                open={label("decline")}
                label={`${label("decline")}: ${who}`}
                title={t("en", "family.requests.decline.title", { name })}
                text={t("en", "family.requests.decline.does", { name })}
                yes={label("decline")}
                no={t("en", "action.cancel")}
                why={whyOf(t("en", "family.requests.failed"))}
                onYes={() => answer(request, false)}
              />
            </Buttons>
          </Card>
        );
      })}
    </Part>
  );
}

/**
 * Only names and ages. Someone without an age has nothing else, and the page says nothing about it:
 * there is a block between the two.
 */
function People({ familyId, people }: { familyId: string; people: FamilyPerson[] }) {
  const go = useGo();
  const members = people.filter(({ state }) => state === "member");
  const left = people.filter(({ state }) => state !== "member");
  return (
    <Part title={t("en", "family.people")}>
      {members.length > 0 ? (
        <Rows>
          {members.map((person) => (
            <Row
              key={person.userId}
              person={fullName(person)}
              title={fullName(person)}
              note={person.age === null ? undefined : ageInWords(person.age)}
              onPress={() => go.to("FamilyPerson", { familyId, userId: person.userId })}
            />
          ))}
        </Rows>
      ) : (
        <Text>{t("en", "family.people.none")}</Text>
      )}
      {members.length > 0 ? (
        <Rows>
          <Row
            kind="family"
            title={t("en", "familyTree.open")}
            onPress={() => go.to("FamilyTree", { familyId })}
          />
        </Rows>
      ) : null}
      {left.map((person) => (
        <Text key={person.userId} variant="bodySmall" emphasis="secondary">
          {t("en", "family.person.left", { name: fullName(person) })}
        </Text>
      ))}
    </Part>
  );
}

function Manage({ all: { family, people }, whyMissing, onDone }: Given) {
  const go = useGo();
  const members = people.filter(({ state }) => state === "member");
  const asked = members.find(({ userId }) => userId === family.offeredToUserId);
  return (
    <Fold title={t("en", "family.manage")}>
      {members.length > 0 ? (
        <>
          <Text>{t("en", "family.leave.handOverFirst")}</Text>
          <Rows>
            <Row
              title={t("en", "family.handOver")}
              note={asked && [t("en", "family.handOver.waiting", { name: asked.firstName })]}
              onPress={() => go.to("FamilyHandOver", { id: family.id })}
            />
          </Rows>
        </>
      ) : null}
      <AskFirst
        open={t("en", "family.close")}
        title={t("en", "family.close.title", { name: family.name })}
        text={t("en", "family.close.does")}
        yes={t("en", "family.close.yes")}
        no={t("en", "action.cancel")}
        why={whyOf(t("en", "family.close.failed"))}
        onYes={async () => {
          try {
            await api.closeFamily(family.id);
          } catch (err) {
            const failed = orNotManager(() => t("en", "family.close.failed"));
            return onDone({ problem: await whyMissing(err, failed) });
          }
          sayNext(t("en", "family.close.done"));
          return go.to("Family");
        }}
      />
    </Fold>
  );
}

function Leave({ all: { family }, whyMissing }: Omit<Given, "onDone">) {
  const go = useGo();
  const failed = t("en", "family.leave.failed");
  return (
    <AskFirst
      opener="quiet"
      open={t("en", "family.leave")}
      title={t("en", "family.leave.title", { name: family.name })}
      text={t("en", "family.leave.does", { days: FAMILY_LIMITS.leftDays })}
      yes={t("en", "family.leave.yes")}
      no={t("en", "family.leave.no")}
      why={whyOf(failed)}
      onYes={async () => {
        try {
          await api.leaveFamily(family.id);
        } catch (err) {
          // They manage it since a moment ago.
          if (await familyProblem(err)) throw new Told(await whyNoFamily(err, failed));
          const why = await whyMissing(err, () => failed);
          // Null: they are not in it any more, and the page says so.
          if (why) throw new Told(why);
          return;
        }
        sayNext(t("en", "family.leave.done"));
        go.to("Family");
      }}
    />
  );
}
