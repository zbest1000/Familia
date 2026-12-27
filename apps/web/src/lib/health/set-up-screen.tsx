"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { isSetup } from "@/lib/after-sign-up";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { useAllDrafts } from "@/lib/drafts";
import { FocusedTitle } from "@/lib/focused-title";
import { type Actions, ScreenForm } from "@/lib/health/screen-form";
import { type Unsaved, useUnsaved } from "@/lib/health/unsaved";
import { useHealth } from "@/lib/health/use-health";
import { HEALTH_SCREENS, screenAfter, screenOf, screenPage } from "@/lib/health-screens";
import { Progress } from "@/lib/progress";
import { useRefocus } from "@/lib/refocus";
import { safeNext, withNext } from "@/lib/safe-next";
import { useSession } from "@/lib/session";

import type { Route } from "next";

/** Where the questions lead in the end, which every address on the way keeps. */
export function useAfterHealth() {
  const wanted = safeNext(useSearchParams().get("next"));
  const next = isSetup(wanted) ? "/home" : wanted;
  return {
    next: next as Route,
    pageOf: (screen: number | "done") => withNext(screenPage(screen), next) as Route,
  };
}

export function SetUpScreen({ number }: { number: number }) {
  return (
    <Suspense fallback={null}>
      <Screen number={number} />
    </Suspense>
  );
}

/** One of the seven screens after signing up. Leaving it in any of its ways counts as seen. */
function Screen({ number }: { number: number }) {
  const router = useRouter();
  const { profile, records } = useHealth();
  const { next, pageOf } = useAfterHealth();
  const { title, why } = screenOf(number);
  const unsaved = useUnsaved();
  const { drop } = useAllDrafts();
  const [asked, setAsks] = useState<"leave" | "goOn" | null>(null);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const seen = { seen: number };
  const [here, elsewhere] = [true, false].map((is) =>
    unsaved.filter(({ screen }) => (screen === number) === is),
  ) as [Unsaved[], Unsaved[]];
  const goTo = (screen: number) => router.push(pageOf(screen));
  const goOn = () => {
    const left = elsewhere.map(({ screen }) => screen);
    router.push(pageOf(screenAfter(number, profile, records, left)));
  };
  const leave = () => router.push(next);
  const ask = (what: typeof asked) => {
    setAsks(what);
    refocus();
  };

  /** On the way on, nothing unsaved is passed, so only this screen can lose something. */
  const lost = asked === "leave" ? unsaved : here;
  // Not any more, if they changed it back meanwhile.
  const asks = lost.length > 0 ? asked : null;
  // Nobody can save half a form for them.
  const begun = lost.find((one) => one.entry);
  function onBegun(open: Actions["open"]) {
    if (!begun?.entry) return;
    setAsks(null);
    if (begun.screen === number) open(begun.entry);
    else goTo(begun.screen);
  }

  function onSubmit({ save }: Actions) {
    const goal = asks ?? "goOn";
    // The answers are saved, but the form that they began is still there.
    const done = begun ? () => ask(goal) : goal === "leave" ? leave : goOn;
    save(done, { what: seen, ...(goal === "leave" && { all: true, wrongOn: goTo }) });
  }

  const buttons = ({ busy, only, open }: Actions) =>
    asks ? (
      <div className="mt-2 flex flex-col gap-3">
        <div data-focus tabIndex={-1} className="text-sm outline-none">
          <p>{t("en", "health.unsaved")}</p>
          <ul className="mt-1 list-disc pl-5">
            {[...new Set(lost.map(({ screen }) => screen))].map((screen) => (
              <li key={screen}>{t("en", screenOf(screen).title)}</li>
            ))}
          </ul>
        </div>
        {begun ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => onBegun(open)}
            className={MAIN_BUTTON}
          >
            {t("en", "health.finishBegun")}
          </button>
        ) : (
          <button type="submit" disabled={busy} className={MAIN_BUTTON}>
            {t("en", asks === "leave" ? "health.saveAndLeave" : "health.saveAndGoOn")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            for (const { key } of lost) drop(key);
            if (asks === "leave") only(seen, leave, true);
            else only(seen, goOn);
          }}
          className={SECOND_BUTTON}
        >
          {t("en", asks === "leave" ? "health.leaveUnsaved" : "health.goOnUnsaved")}
        </button>
        <button type="button" disabled={busy} onClick={() => ask(null)} className={SECOND_BUTTON}>
          {t("en", "health.stay")}
        </button>
      </div>
    ) : (
      <div className="mt-2 flex flex-col gap-3">
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", busy ? "form.saving" : "action.continue")}
        </button>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => (here.length > 0 ? ask("goOn") : only(seen, goOn))}
            className={`flex-1 ${SECOND_BUTTON}`}
          >
            {t("en", "health.skip")}
          </button>
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => (unsaved.length > 0 ? ask("leave") : only(seen, leave, true))}
            className={`flex-1 ${SECOND_BUTTON}`}
          >
            {t("en", "health.finishLater")}
          </button>
        </div>
        {number > 1 ? (
          <Link
            href={pageOf(number - 1)}
            className="inline-flex min-h-11 items-center self-start text-sm underline"
          >
            {t("en", "action.back")}
          </Link>
        ) : null}
      </div>
    );

  return (
    <main className="mx-auto max-w-md px-4 py-10">
      <Progress stage="progress.health" step={number} of={HEALTH_SCREENS.length} />
      <FocusedTitle>{t("en", title)}</FocusedTitle>
      <Text className="mt-3">{t("en", why)}</Text>
      <OnlyYou />
      <ScreenForm
        number={number}
        page={pageOf(number)}
        onSubmit={onSubmit}
        {...(asks && { step: asks })}
      >
        {(actions) => <div ref={area}>{buttons(actions)}</div>}
      </ScreenForm>
    </main>
  );
}

/** Who can see the answers, in every place that asks for them. */
export function OnlyYou() {
  const { familyEnabled } = useSession();
  return (
    <Text emphasis="secondary" className="mt-2 text-sm">
      {t("en", familyEnabled ? "health.onlyYou" : "health.onlyYou.noFamily")}{" "}
      {t("en", "health.optional")}
    </Text>
  );
}
