"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { isSetup } from "@/lib/after-sign-up";
import { MAIN_BUTTON, SECOND_BUTTON } from "@/lib/buttons";
import { FocusedTitle } from "@/lib/focused-title";
import { type Actions, ScreenForm } from "@/lib/health/screen-form";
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
  const [asksToLeave, setAsksToLeave] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  const seen = { seen: number };
  const goOn = () => router.push(pageOf(screenAfter(number, profile, records)));
  const leave = () => router.push(next);
  const ask = (on: boolean) => {
    setAsksToLeave(on);
    refocus();
  };

  const buttons = ({ busy, isUnsaved, only, forget }: Actions) =>
    asksToLeave ? (
      <div className="mt-2 flex flex-col gap-3">
        <Text data-focus tabIndex={-1} className="text-sm outline-none">
          {t("en", "health.unsaved")}
        </Text>
        <button type="submit" disabled={busy} className={MAIN_BUTTON}>
          {t("en", "health.saveAndLeave")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            forget();
            only(seen, leave, true);
          }}
          className={SECOND_BUTTON}
        >
          {t("en", "health.leaveUnsaved")}
        </button>
        <button type="button" disabled={busy} onClick={() => ask(false)} className={SECOND_BUTTON}>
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
            onClick={() => only(seen, goOn)}
            className={`flex-1 ${SECOND_BUTTON}`}
          >
            {t("en", "health.skip")}
          </button>
          <button
            type="button"
            data-focus
            disabled={busy}
            onClick={() => (isUnsaved ? ask(true) : only(seen, leave, true))}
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
        onSubmit={({ save }) => save(asksToLeave ? leave : goOn, seen)}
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
