"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useCallback, useEffect, useState } from "react";

import { afterFamily, toHealthQuestions } from "@/lib/after-sign-up";
import { api } from "@/lib/api";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { CreateFamily, NEW_FAMILY } from "@/lib/create-family";
import { FocusedTitle } from "@/lib/focused-title";
import { JoinFamily } from "@/lib/join-family";
import { useJoinToken } from "@/lib/join-link";
import { LoadFailed } from "@/lib/load-failed";
import { Progress } from "@/lib/progress";
import { useRefocus } from "@/lib/refocus";
import { safeNext } from "@/lib/safe-next";
import { useSaving } from "@/lib/saving";
import { Settled } from "@/lib/settled";

/** After the three steps of (auth)/signup/sign-up.tsx. */
const STEP = 4;

export default function SetUpFamilyPage() {
  return (
    <Suspense fallback={null}>
      <SetUpFamily />
    </Suspense>
  );
}

type Choice = "create" | "join" | "open";
type Named = { id: string; name: string };
/**
 * What they did here before, if the page was loaded again or they came back to it. `joined`:
 * someone has let them in since.
 */
type Before = { families: Named[]; joined: Named[]; asked: Named[] };

async function whatWasDone(): Promise<Before> {
  const [families, requests] = await Promise.all([api.listFamilies(), api.myJoinRequests()]);
  return {
    families: families.filter(({ isCreator }) => isCreator),
    joined: families.filter(({ isCreator }) => !isCreator),
    asked: requests.map(({ id, familyName }) => ({ id, name: familyName })),
  };
}

function SetUpFamily() {
  const link = useJoinToken();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [before, setBefore] = useState<Before | null>(null);
  const [failed, setFailed] = useState(false);
  const { busy: isCreating } = useSaving(NEW_FAMILY);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  const next = afterFamily(safeNext(useSearchParams().get("next")));
  // A new page each time, because this one may use the camera and those may not.
  const goOn = (to = next) => window.location.assign(toHealthQuestions(to));
  const onNotNow = () => {
    link.forget();
    goOn();
  };

  // Or else someone could make a second family without knowing that the first one is there.
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setBefore(await whatWasDone());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  // Someone who came by a link begins with that. Only once, because the link is forgotten as
  // soon as it was used.
  const { token } = link;
  useEffect(() => {
    if (token) setChoice((some) => some ?? "join");
  }, [token]);

  /** Where they can invite others, or see who is there. */
  const toThe = ([one, ...more]: Named[]) =>
    one && more.length === 0 ? `/family/${one.id}` : "/family";

  function choose(what: Choice) {
    setChoice(what);
    refocus();
  }

  /** What they did meanwhile counts too, also if they never heard that it worked. */
  function onBack() {
    choose("open");
    void load();
  }

  const notNow = (
    <button type="button" onClick={onNotNow} className={SECOND_BUTTON}>
      {t("en", "action.notNow")}
    </button>
  );

  if (typeof token === "undefined") return null;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Progress stage="progress.account" step={STEP} of={STEP} />
      <FocusedTitle>{t("en", "family.setup.title")}</FocusedTitle>
      <div ref={area}>
        {created ? (
          <Created onGoOn={() => goOn(`/family/${created}`)} />
        ) : choice === "create" ? (
          // Not while it is being created, or they could create it again without knowing. That
          // ends soon, also without a connection.
          <Chosen title={t("en", "family.new.title")} onBack={onBack} busy={isCreating}>
            <CreateFamily
              // There is no Family to look under yet.
              unsure="family.setup.unsure"
              onCreated={(id) => {
                link.forget();
                setCreated(id);
                refocus();
              }}
            />
          </Chosen>
        ) : choice === "join" ? (
          <Chosen title={t("en", "join.title")} onBack={onBack}>
            <JoinFamily
              link={link}
              signedIn
              onNotNow={() => goOn()}
              goOn={
                <button type="button" onClick={() => goOn()} className={MAIN_BUTTON}>
                  {t("en", "action.continue")}
                </button>
              }
            />
          </Chosen>
        ) : failed ? (
          <div className="mt-6 flex flex-col gap-3">
            <LoadFailed message={t("en", "family.setup.loadFailed")} onRetry={() => void load()} />
            {notNow}
          </div>
        ) : !before || (token && !choice) ? (
          <Text emphasis="secondary" className="mt-4">
            {t("en", "state.loading")}
          </Text>
        ) : before.families.length > 0 ? (
          <Created
            names={before.families.map(({ name }) => name)}
            onGoOn={() => goOn(toThe(before.families))}
          />
        ) : before.joined.length + before.asked.length > 0 && !choice ? (
          <Card className="mt-6 flex flex-col items-start gap-3">
            <div className="max-w-full space-y-2 break-words">
              {before.joined.map(({ id, name }) => (
                <Text key={id}>
                  <strong>{t("en", "family.setup.joined", { name })}</strong>
                </Text>
              ))}
              {before.asked.map(({ id, name }) => (
                <Text key={id}>
                  <strong>{t("en", "family.setup.asked", { name })}</strong>
                </Text>
              ))}
              {before.asked.length > 0 ? <Text>{t("en", "join.waiting.next")}</Text> : null}
              {before.joined.length > 0 ? <Text>{t("en", "family.setup.joinedNext")}</Text> : null}
            </div>
            <button
              type="button"
              onClick={() => goOn(before.joined.length > 0 ? toThe(before.joined) : next)}
              className={MAIN_BUTTON}
            >
              {t("en", "action.continue")}
            </button>
            <ToChoices onClick={() => choose("open")} />
          </Card>
        ) : (
          <>
            <Text className="mt-4">{t("en", "family.setup.intro")}</Text>
            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                data-focus
                onClick={() => choose("create")}
                className={MAIN_BUTTON}
              >
                {t("en", "family.new.title")}
              </button>
              <button type="button" onClick={() => choose("join")} className={SECOND_BUTTON}>
                {t("en", "join.title")}
              </button>
              {notNow}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/** `names`: of what they made before the page was loaded again. */
function Created({ names = [], onGoOn }: { names?: string[]; onGoOn: () => void }) {
  return (
    <Settled>
      <Heading level={2} data-focus tabIndex={-1} className="mt-6 !text-xl outline-none">
        {t("en", "family.setup.created")}
      </Heading>
      {names.map((name, i) => (
        <Text key={i} className="mt-2 break-words font-semibold">
          {name}
        </Text>
      ))}
      <Text className="mt-2">{t("en", "family.setup.createdNext")}</Text>
      <button type="button" onClick={onGoOn} className={`mt-4 ${MAIN_BUTTON}`}>
        {t("en", "action.continue")}
      </button>
    </Settled>
  );
}

/** One of the choices, with the way back to the others. */
function Chosen({
  title,
  onBack,
  busy = false,
  children,
}: {
  title: string;
  onBack: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <Heading level={2} data-focus tabIndex={-1} className="mt-6 !text-xl outline-none">
        {title}
      </Heading>
      {children}
      <div className="mt-6">
        <ToChoices onClick={onBack} disabled={busy} />
      </div>
    </>
  );
}

const ToChoices = ({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="inline-flex min-h-11 items-center text-left underline disabled:opacity-50"
  >
    {t("en", "family.setup.others")}
  </button>
);
