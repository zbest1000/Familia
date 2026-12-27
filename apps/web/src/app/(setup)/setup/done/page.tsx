"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK } from "@/lib/buttons";
import { FocusedTitle } from "@/lib/focused-title";
import { useAfterHealth } from "@/lib/health/set-up-screen";
import { useHealth } from "@/lib/health/use-health";
import { countAnswered, HEALTH_SCREENS, nextScreen } from "@/lib/health-screens";

export default function SetUpDonePage() {
  return (
    <Suspense fallback={null}>
      <Done />
    </Suspense>
  );
}

/** The end of signing up: what is left, and the second sign-in step for those without one. */
function Done() {
  const { profile, records } = useHealth();
  const { next, pageOf } = useAfterHealth();
  const [offersStep, setOffersStep] = useState(false);
  useEffect(() => {
    // Without an answer it offers nothing: they may have it, and Me tells.
    api.secondStepStatus().then(
      ({ on }) => setOffersStep(!on),
      () => undefined,
    );
  }, []);

  const count = countAnswered(profile, records);
  const left = nextScreen(profile, records);
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <FocusedTitle>{t("en", "health.done.title")}</FocusedTitle>
      <Text className="mt-4">
        {count === HEALTH_SCREENS.length
          ? t("en", "health.done.all")
          : t("en", "health.done.about", { count })}
      </Text>
      {left === "done" ? null : (
        <Link href={pageOf(left)} className="mt-2 inline-flex min-h-11 items-center underline">
          {t("en", "health.done.skipped")}
        </Link>
      )}
      {offersStep ? (
        <Card className="mt-6">
          <Heading level={2} className="!text-xl">
            {t("en", "secondStep.title")}
          </Heading>
          <Text className="mt-2 text-sm">{t("en", "secondStep.intro")}</Text>
          <Link href="/me/security" className="mt-2 inline-flex min-h-11 items-center underline">
            {t("en", "secondStep.setUp")}
          </Link>
        </Card>
      ) : null}
      <Link href={next} className={`mt-6 w-full justify-center ${MAIN_LINK}`}>
        {t("en", next === "/home" ? "health.done.home" : "health.done.next")}
      </Link>
    </main>
  );
}
