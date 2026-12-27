"use client";

import { type CopyKey, t, WAS_MEMBER_NOTE } from "@familia/copy";
import { familyProblem } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";

import { api, apiSignedOut } from "@/lib/api";
import { MAIN_BUTTON, MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { readJoinLink, type useJoinToken } from "@/lib/join-link";
import { LoadFailed } from "@/lib/load-failed";
import { useNameAndAge } from "@/lib/name-and-age";
import { NewPageLink } from "@/lib/new-page-link";
import { useRefocus } from "@/lib/refocus";
import { ScanCode } from "@/lib/scan-code";
import { Settled } from "@/lib/settled";
import { whyNotSurelySaved } from "@/lib/why-failed";
import { whyNoFamily } from "@/lib/why-no-family";

type Family = Awaited<ReturnType<typeof api.previewFamily>>;
/** What became of asking to join. */
type Asked = { is: "waiting"; family: Family } | { is: "member"; familyId: string };

/**
 * From a link to having asked: finds a link if there is none, shows what it opens, and asks.
 * It needs a page that may scan: see lib/scan-code.tsx.
 */
export function JoinFamily({
  link: { token, isCutOff, keep, forget },
  signedIn,
  onNotNow,
  goOn,
}: {
  link: ReturnType<typeof useJoinToken>;
  signedIn: boolean;
  /** They don't want to join this one. The link is forgotten already. */
  onNotNow: () => void;
  /** Where to go once they have asked. */
  goOn: ReactNode;
}) {
  const [asked, setAsked] = useState<Asked | null>(null);
  /** Why the last link can't be used. */
  const [problem, setProblem] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const drop = useCallback(
    (why: string) => {
      forget();
      setAsked(null);
      setProblem(why);
      refocus();
    },
    [forget, refocus],
  );
  const onLink = useCallback(
    (found: string) => {
      setProblem(null);
      keep(found);
    },
    [keep],
  );

  const onAsked = useCallback(
    (result: Asked) => {
      forget();
      setAsked(result);
      refocus();
    },
    [forget, refocus],
  );

  const why = problem ?? (isCutOff ? t("en", "join.cutOff") : null);
  // Another link was opened since, in the same tab.
  const result = token || isCutOff ? null : asked;
  return (
    <div ref={area} className="mt-6">
      {result?.is === "member" ? (
        <Card className="flex flex-col items-start gap-3">
          <Text data-focus role="status" tabIndex={-1} className="outline-none">
            {t("en", "join.member")}
          </Text>
          <NewPageLink href={`/family/${result.familyId}`} className={MAIN_LINK}>
            {t("en", "join.openFamily")}
          </NewPageLink>
        </Card>
      ) : result ? (
        <Card className="flex flex-col items-start gap-3">
          <div data-focus role="status" tabIndex={-1} className="space-y-2 outline-none">
            <Text>
              <strong>{t("en", "join.waiting", { name: result.family.creatorFirstName })}</strong>
            </Text>
            <Text>{t("en", "join.waiting.next")}</Text>
          </div>
          {goOn}
        </Card>
      ) : token ? (
        <Opened
          key={token}
          token={token}
          signedIn={signedIn}
          onNotWorking={drop}
          onAsked={onAsked}
          onNotNow={() => {
            forget();
            onNotNow();
          }}
        />
      ) : token === null ? (
        <>
          {why ? (
            <Text
              data-focus
              role="alert"
              tabIndex={-1}
              emphasis="error"
              className="mb-4 outline-none"
            >
              {why}
            </Text>
          ) : null}
          <Text className="mb-6">{t("en", "join.how")}</Text>
          <ScanCode onLink={onLink} />
        </>
      ) : (
        <Text emphasis="secondary">{t("en", "state.loading")}</Text>
      )}
    </div>
  );
}

type Mine = { id: string; isThisOne: boolean };

/**
 * Which of their own families a link may be for. Only whoever manages one can tell for sure,
 * because the API gives nobody else its link. The others are asked. Null if there is none, or
 * no answer: then they hear it once they ask to join.
 */
async function sameOfMine(family: Family, token: string): Promise<Mine | null> {
  try {
    const same = (await api.listFamilies()).filter(
      (one) => one.name === family.name && one.creatorFirstName === family.creatorFirstName,
    );
    for (const { id } of same.filter((one) => one.isCreator)) {
      const link = await api.familyLink(id).catch(() => null);
      if (link && readJoinLink(link.url) === token) return { id, isThisOne: true };
    }
    const other = same.find((one) => !one.isCreator);
    return other ? { id: other.id, isThisOne: false } : null;
  } catch {
    return null;
  }
}

/** What a link opens, and what someone can do with it. */
function Opened({
  token,
  signedIn,
  onNotWorking,
  onAsked,
  onNotNow,
}: {
  token: string;
  signedIn: boolean;
  onNotWorking: (why: string) => void;
  onAsked: (asked: Asked) => void;
  onNotNow: () => void;
}) {
  const [family, setFamily] = useState<Family | null>(null);
  /** One of theirs that looks the same. */
  const [mine, setMine] = useState<Mine | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const found = await (signedIn ? api : apiSignedOut).previewFamily(token);
      const same = signedIn ? await sameOfMine(found, token) : null;
      if (same?.isThisOne) return onAsked({ is: "member", familyId: same.id });
      setMine(same);
      setFamily(found);
    } catch (err) {
      if (await familyProblem(err)) onNotWorking(t("en", "join.notWorking"));
      else setFailed(true);
    }
  }, [token, signedIn, onNotWorking, onAsked]);
  useEffect(() => void load(), [load]);

  if (failed) {
    return <LoadFailed message={t("en", "join.loadFailed")} onRetry={() => void load()} />;
  }
  if (!family) return <Text emphasis="secondary">{t("en", "state.loading")}</Text>;

  const { name, creatorFirstName, members } = family;
  const count: CopyKey = members === 1 ? "join.onePerson" : "join.people";
  const notNow = (busy: boolean) => (
    <button type="button" disabled={busy} onClick={onNotNow} className={SECOND_BUTTON}>
      {t("en", "action.notNow")}
    </button>
  );
  return (
    <>
      <div className="break-words">
        <Heading level={2}>{name}</Heading>
        <Text className="mt-1">
          {t("en", "join.managedBy", { name: creatorFirstName })} {t("en", count, { members })}
        </Text>
      </div>
      {mine ? (
        <Card
          role="status"
          className="mt-4 flex flex-col items-start gap-3 break-words [&>*]:max-w-full"
        >
          <Text>{t("en", "join.sameName", { name, creator: creatorFirstName })}</Text>
          <NewPageLink href={`/family/${mine.id}`} className={MAIN_LINK}>
            {t("en", "join.openFamily")}
          </NewPageLink>
        </Card>
      ) : null}
      {signedIn ? (
        <Ask
          family={family}
          token={token}
          mayBeIn={mine !== null}
          onAsked={onAsked}
          notNow={notNow}
          drop={onNotWorking}
        />
      ) : (
        <div className="mt-6 space-y-4">
          <Text>{t("en", "join.accountFirst")}</Text>
          <div className="flex flex-wrap items-center gap-3">
            <NewPageLink href="/signup?next=%2Fjoin" className={MAIN_LINK}>
              {t("en", "landing.signUp")}
            </NewPageLink>
            <NewPageLink
              href="/signin?next=%2Fjoin"
              className={`inline-flex items-center ${SECOND_BUTTON}`}
            >
              {t("en", "landing.signIn")}
            </NewPageLink>
            {notNow(false)}
          </div>
        </div>
      )}
    </>
  );
}

function Ask({
  family,
  token,
  mayBeIn,
  onAsked,
  notNow,
  drop,
}: {
  family: Family;
  token: string;
  /** Then opening the family is what stands out. */
  mayBeIn: boolean;
  onAsked: (asked: Asked) => void;
  notNow: (busy: boolean) => ReactNode;
  drop: (why: string) => void;
}) {
  const { agreed, box } = useNameAndAge(t("en", "join.whoSees", { name: family.creatorFirstName }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLFormElement>();

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const accept = agreed();
    if (!accept) return;
    setBusy(true);
    const wasOnline = navigator.onLine;
    try {
      const answer = await api.askToJoin(token, accept);
      onAsked(
        answer.state === "member"
          ? { is: "member", familyId: answer.familyId }
          : { is: "waiting", family },
      );
    } catch (err) {
      const problem = await familyProblem(err);
      const why = problem
        ? await whyNoFamily(err, "")
        : whyNotSurelySaved(err, {
            wasOnline,
            failed: t("en", "join.failed"),
            unsure: t("en", "join.unsure"),
          });
      // This link is of no more use to them.
      if (problem === "link_not_working" || problem === "request_declined") return drop(why);
      setError(why);
      setBusy(false);
      refocus();
    }
  }

  return (
    <>
      {/* Only a warning is ever said. No warning doesn't mean that nobody is there. */}
      {family.someoneYouBlocked ? (
        <Card role="alert" className="mt-4">
          <Text className="font-semibold">{t("en", "join.someoneYouBlocked")}</Text>
          <Text className="mt-1 text-sm">{t("en", "join.someoneYouBlocked.still")}</Text>
        </Card>
      ) : family.wasMember ? (
        <Text className="mt-4">{WAS_MEMBER_NOTE}</Text>
      ) : null}
      <Settled className="mt-6">
        <form
          ref={area}
          noValidate
          onSubmit={(e) => void onSubmit(e)}
          className="flex flex-col gap-4"
        >
          {box}
          <div className="flex flex-wrap items-end gap-3">
            <button
              type="submit"
              data-focus
              disabled={busy}
              className={mayBeIn ? SECOND_BUTTON : MAIN_BUTTON}
            >
              {t("en", "join.ask")}
            </button>
            {notNow(busy)}
          </div>
          {error ? (
            <Text role="alert" emphasis="error" className="text-sm">
              {error}
            </Text>
          ) : null}
        </form>
      </Settled>
    </>
  );
}
