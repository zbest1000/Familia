"use client";

import { t } from "@familia/copy";
import { type ListedPlan, planTiming } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON, SECOND_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { cardPage, editPlanPage, NEW_PLAN } from "@/lib/insurance/pages";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";
import { dateInWords, todayHere } from "@/lib/records/dates";
import { whyFailed } from "@/lib/why-failed";

/** All plans, the ones that have ended last. Only the end of each member ID, until they ask. */
export function PlanList() {
  const [plans, setPlans] = useState<ListedPlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    try {
      setPlans(await api.listInsurancePlans());
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const hasEnded = (plan: ListedPlan) => Number(planTiming(plan, todayHere()) === "ended");
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind="insurance">
        <Heading level={1}>{t("en", "insurance.title")}</Heading>
        <Text emphasis="secondary" className="mt-2">
          {t("en", "insurance.intro")}
        </Text>
        <Link href={NEW_PLAN} className={`mt-4 ${MAIN_LINK}`}>
          {t("en", "insurance.add")}
        </Link>
      </KindHead>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "insurance.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !plans || plans.length === 0 ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", plans ? "insurance.none" : "state.loading")}
        </Text>
      ) : (
        <ul className="mt-6 flex flex-col gap-4">
          {[...plans]
            .sort((a, b) => hasEnded(a) - hasEnded(b))
            .map((plan) => (
              <li key={plan.id}>
                <Plan plan={plan} />
              </li>
            ))}
        </ul>
      )}
    </main>
  );
}

function Plan({ plan }: { plan: ListedPlan }) {
  const { id, insurer, planName, isPrimary, endsOn, startsOn } = plan;
  const { locale } = useDates();
  const type = t("en", `insurance.type.${plan.type}`);
  /** For a screen reader, which hears the buttons of several plans. */
  const ofPlan = (action: string) => t("en", "insurance.ofPlan", { action, insurer, type });
  const timing = planTiming(plan, todayHere());
  const words = (day: string) => dateInWords(locale, { value: day, precision: "day" });
  return (
    <Card>
      <Heading level={2} className="!text-xl [overflow-wrap:anywhere]">
        {insurer}
      </Heading>
      <Text emphasis="secondary" className="[overflow-wrap:anywhere]">
        {[type, planName, isPrimary && t("en", "insurance.main")].filter(Boolean).join(" · ")}
      </Text>
      {timing === "ended" && endsOn ? (
        <Text className="mt-2">{t("en", "insurance.card.ended", { date: words(endsOn) })}</Text>
      ) : timing === "notStarted" && startsOn ? (
        <Text className="mt-2">
          {t("en", "insurance.card.notStarted", { date: words(startsOn) })}
        </Text>
      ) : null}
      {plan.memberIdUnreadable ? (
        <Text className="mt-2">{t("en", "insurance.memberIdUnreadable")}</Text>
      ) : plan.memberIdEnd === null ? null : (
        <MemberId id={id} end={plan.memberIdEnd} ofPlan={ofPlan} />
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          href={cardPage(id)}
          aria-label={ofPlan(t("en", "insurance.show"))}
          className={MAIN_LINK}
        >
          {t("en", "insurance.show")}
        </Link>
        <Link
          href={editPlanPage(id)}
          aria-label={ofPlan(t("en", "insurance.change"))}
          className={SECOND_LINK}
        >
          {t("en", "insurance.change")}
        </Link>
      </div>
    </Card>
  );
}

/** Someone beside them may look at the list, so the whole number only comes when they ask. */
function MemberId({
  id,
  end,
  ofPlan,
}: {
  id: string;
  end: string;
  ofPlan: (action: string) => string;
}) {
  const [whole, setWhole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onPress() {
    setError(null);
    if (whole) return setWhole(null);
    try {
      const plan = await api.getInsurancePlan(id);
      setWhole(plan.memberId);
      if (plan.memberIdUnreadable) setError(t("en", "insurance.memberIdUnreadable"));
    } catch (err) {
      setError(whyFailed(err, t("en", "insurance.oneLoadFailed")));
    }
  }

  const action = t("en", whole ? "insurance.hide" : "insurance.reveal");
  return (
    <div className="mt-2">
      <div aria-live="polite">
        {whole ? (
          <Text>
            {t("en", "insurance.memberId")}{" "}
            <span translate="no" className="font-medium [overflow-wrap:anywhere]">
              {whole}
            </span>
          </Text>
        ) : (
          <Text>
            {end ? t("en", "insurance.memberIdEnds", { end }) : t("en", "insurance.memberIdSaved")}
          </Text>
        )}
      </div>
      <button
        type="button"
        aria-label={ofPlan(action)}
        onClick={() => void onPress()}
        className={`mt-2 ${SECOND_BUTTON}`}
      >
        {action}
      </button>
      {error ? (
        <Text role="alert" emphasis="error" className="mt-2 text-sm">
          {error}
        </Text>
      ) : null}
    </div>
  );
}
