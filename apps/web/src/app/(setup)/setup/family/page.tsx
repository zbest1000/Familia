"use client";

import { t } from "@familia/copy";
import { Heading, Text } from "@familia/ui-web";
import { useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";

import { toHealthQuestions } from "@/lib/after-sign-up";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { CreateFamily } from "@/lib/create-family";
import { FocusedTitle } from "@/lib/focused-title";
import { JoinFamily } from "@/lib/join-family";
import { useJoinToken } from "@/lib/join-link";
import { Progress } from "@/lib/progress";
import { useRefocus } from "@/lib/refocus";
import { safeNext } from "@/lib/safe-next";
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

function SetUpFamily() {
  const link = useJoinToken();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();

  // What /join is for is done here.
  const wanted = safeNext(useSearchParams().get("next"));
  const next = /^\/join\b/.test(wanted) ? "/home" : wanted;
  // A new page each time, because this one may use the camera and those may not.
  const goOn = (to = next) => window.location.assign(toHealthQuestions(to));
  const onNotNow = () => {
    link.forget();
    goOn();
  };

  // Someone who came by a link begins with that. Only once, because the link is forgotten as
  // soon as it was used.
  const first = link.token === undefined ? null : link.token ? "join" : "open";
  useEffect(() => setChoice((some) => some ?? first), [first]);

  function choose(what: Choice) {
    setChoice(what);
    refocus();
  }

  if (!choice) return null;
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <Progress stage="progress.account" step={STEP} of={STEP} />
      <FocusedTitle>{t("en", "family.setup.title")}</FocusedTitle>
      <div ref={area}>
        {created ? (
          <Settled>
            <Heading level={2} data-focus tabIndex={-1} className="mt-6 !text-xl outline-none">
              {t("en", "family.setup.created")}
            </Heading>
            <Text className="mt-2">{t("en", "family.setup.createdNext")}</Text>
            <button
              type="button"
              // Where they can invite others.
              onClick={() => goOn(`/family/${created}`)}
              className={`mt-4 ${MAIN_BUTTON}`}
            >
              {t("en", "action.continue")}
            </button>
          </Settled>
        ) : choice === "create" ? (
          <Chosen title={t("en", "family.new.title")} onBack={() => choose("open")}>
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
          <Chosen title={t("en", "join.title")} onBack={() => choose("open")}>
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
              <button type="button" onClick={onNotNow} className={SECOND_BUTTON}>
                {t("en", "action.notNow")}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/** One of the choices, with the way back to the others. */
function Chosen({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <Heading level={2} data-focus tabIndex={-1} className="mt-6 !text-xl outline-none">
        {title}
      </Heading>
      {children}
      <button
        type="button"
        onClick={onBack}
        className="mt-6 inline-flex min-h-11 items-center underline"
      >
        {t("en", "family.setup.others")}
      </button>
    </>
  );
}
