"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { type Records, thatCount } from "@/lib/health/use-health";
import { countAnswered, nextScreen, screenPage } from "@/lib/health-screens";
import { useRefocus } from "@/lib/refocus";
import { Said } from "@/lib/said";

import type { HealthProfile } from "@familia/domain";

/**
 * On Home, until all is answered or the person closes it, which counts on all their devices.
 * It only offers the questions. Me always has them, so if this can't be loaded, nothing is said.
 */
export function SetUpCard({ records: all }: { records: Records }) {
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [said, setSaid] = useState<"dismissed" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const { area, refocus } = useRefocus<HTMLDivElement>();
  useEffect(() => {
    api.getHealthProfile().then(setProfile, () => undefined);
  }, []);
  if (!profile) return null;

  const records: Records = {
    allergies: thatCount(all.allergies),
    medications: thatCount(all.medications),
    conditions: thatCount(all.conditions),
  };
  const next = nextScreen(profile, records);
  const isOpen = !profile.promptDismissedAt && next !== "done";

  async function onDismiss() {
    setBusy(true);
    setSaid(null);
    try {
      setProfile(await api.changeHealthProfile({ dismissPrompt: true }));
      setSaid("dismissed");
    } catch {
      setSaid("failed");
    }
    setBusy(false);
    refocus();
  }

  const answers = (text: "home.endedLink" | "home.setUp.dismissedLink") => (
    <Link href="/me/health" className="inline-flex min-h-11 items-center underline">
      {t("en", text)}
    </Link>
  );
  return (
    <div ref={area} className="space-y-4 empty:hidden">
      {profile.endedAnswers.length > 0 ? (
        <Card>
          {/* Not which one: others can see this page. */}
          <Text>{t("en", "home.ended")}</Text>
          {answers("home.endedLink")}
        </Card>
      ) : null}
      {isOpen ? (
        <Card>
          <Heading level={2} className="!text-xl">
            {t("en", "home.setUp")}
          </Heading>
          <Text emphasis="secondary" className="mt-1">
            {t("en", "home.setUp.about", { count: countAnswered(profile, records) })}
          </Text>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Link href={screenPage(next)} className={MAIN_LINK}>
              {t("en", "home.setUp.go")}
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onDismiss()}
              className={SECOND_BUTTON}
            >
              {t("en", "home.setUp.dismiss")}
            </button>
          </div>
          <Said failed className="mt-2">
            {said === "failed" ? t("en", "home.setUp.dismissFailed") : null}
          </Said>
        </Card>
      ) : null}
      {said === "dismissed" ? (
        <Card>
          <Said className="">{t("en", "home.setUp.dismissed")}</Said>
          {answers("home.setUp.dismissedLink")}
        </Card>
      ) : null}
    </div>
  );
}
