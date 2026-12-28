"use client";

import { type CopyKey, t } from "@familia/copy";
import { dialable, type InsurancePlan, PLAN_SIDES, planTiming } from "@familia/domain";
import { isNotFound } from "@familia/sdk";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { api } from "@/lib/api";
import { AskFirst } from "@/lib/ask-first";
import { SECOND_LINK } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { useDraft } from "@/lib/drafts";
import { photoIdOf } from "@/lib/insurance/form";
import { editPlanPage, planKey, PLANS } from "@/lib/insurance/pages";
import { CardPhoto } from "@/lib/insurance/photo";
import { usePlan } from "@/lib/insurance/use-plan";
import { LoadFailed } from "@/lib/load-failed";
import { fullName } from "@/lib/names";
import { KindHead } from "@/lib/record-looks";
import { dateInWords, todayHere } from "@/lib/records/dates";
import { useSaving } from "@/lib/saving";
import { useSession } from "@/lib/session";

/**
 * "Show my card": what someone at a counter asks for, in large letters and in the order in which
 * they ask, first.
 */
export function CardPage({ id }: { id: string }) {
  const { loaded, retry } = usePlan(id);
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      {/* The same one before and after loading, because it has the focus. */}
      <KindHead kind="insurance">
        <Heading level={1} className="[overflow-wrap:anywhere]">
          {loaded.is === "here" ? loaded.plan.insurer : t("en", "insurance.card")}
        </Heading>
      </KindHead>
      {loaded.is === "here" ? (
        <OnCard plan={loaded.plan} />
      ) : loaded.is === "failed" ? (
        <LoadFailed className="mt-6" message={t("en", "insurance.oneLoadFailed")} onRetry={retry} />
      ) : (
        <Text emphasis="secondary" className="mt-4">
          {t("en", loaded.is === "gone" ? "insurance.notFound" : "state.loading")}
        </Text>
      )}
      <Link href={PLANS} className="mt-6 inline-flex min-h-11 items-center underline">
        {t("en", "insurance.all")}
      </Link>
    </main>
  );
}

function OnCard({ plan }: { plan: InsurancePlan }) {
  const { user } = useSession();
  const { locale } = useDates();
  const { startsOn, endsOn } = plan;
  const words = (day: string) => dateInWords(locale, { value: day, precision: "day" });
  const timing = planTiming(plan, todayHere());
  const sides = PLAN_SIDES.filter((side) => photoIdOf(plan, side));
  const phones = (["providerPhone", "memberPhone", "pharmacyPhone"] as const).filter(
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    (name) => plan[name],
  );
  const costs = (["deductible", "outOfPocketMax", "copays"] as const).filter(
    // eslint-disable-next-line security/detect-object-injection -- one of three names
    (name) => plan[name],
  );
  const about = [
    t("en", `insurance.type.${plan.type}`),
    plan.planName,
    plan.isPrimary && t("en", "insurance.main"),
  ];
  return (
    <>
      <Text className="mt-1 text-lg [overflow-wrap:anywhere]">
        {about.filter(Boolean).join(" · ")}
      </Text>
      {timing === "ended" && endsOn ? (
        <Text className="mt-3 font-semibold">
          {t("en", "insurance.card.ended", { date: words(endsOn) })}
        </Text>
      ) : timing === "notStarted" && startsOn ? (
        <Text className="mt-3 font-semibold">
          {t("en", "insurance.card.notStarted", { date: words(startsOn) })}
        </Text>
      ) : null}

      <Card className="mt-4">
        <dl className="flex flex-col gap-4">
          <Known name="insurance.memberId" value={plan.memberId} large />
          <Known name="insurance.card.name" value={fullName(user)} />
          <Known name="insurance.holderName" value={plan.holderName} />
          <Known name="insurance.groupNumber" value={plan.groupNumber} />
          <Known name="insurance.rxBin" value={plan.rxBin} />
          <Known name="insurance.rxPcn" value={plan.rxPcn} />
        </dl>
        {plan.memberId ? null : (
          <Text emphasis="secondary" className="mt-4">
            {t(
              "en",
              plan.memberIdUnreadable
                ? "insurance.memberIdUnreadable"
                : "insurance.card.noMemberId",
            )}
          </Text>
        )}
        {timing !== "notStarted" && startsOn ? (
          <Text emphasis="secondary" className="mt-4">
            {t("en", "insurance.card.started", { date: words(startsOn) })}
          </Text>
        ) : null}
        {timing !== "ended" && endsOn ? (
          <Text emphasis="secondary" className="mt-1">
            {t("en", "insurance.card.ends", { date: words(endsOn) })}
          </Text>
        ) : null}
      </Card>

      {sides.length > 0 ? (
        <Card className="mt-4">
          <Heading level={2} className="!text-xl">
            {t("en", "insurance.card.photos")}
          </Heading>
          <Text emphasis="secondary" className="mb-3 mt-1 text-sm">
            {t("en", "insurance.card.larger")}
          </Text>
          <div className="grid gap-4 sm:grid-cols-2">
            {sides.map((side) => (
              <CardPhoto key={side} planId={plan.id} side={side} />
            ))}
          </div>
        </Card>
      ) : null}

      {phones.length > 0 ? (
        <Card className="mt-4">
          <Heading level={2} className="!text-xl">
            {t("en", "insurance.card.phones")}
          </Heading>
          <dl className="mt-3 flex flex-col gap-3">
            {phones.map((name) => (
              // eslint-disable-next-line security/detect-object-injection -- one of three names
              <Phone key={name} name={`insurance.${name}`} phone={plan[name] ?? ""} />
            ))}
          </dl>
        </Card>
      ) : null}

      {costs.length > 0 ? (
        <Card className="mt-4">
          <Heading level={2} className="!text-xl">
            {t("en", "insurance.card.costs")}
          </Heading>
          <Text emphasis="secondary" className="mt-1 text-sm">
            {t("en", "insurance.costs.about")}
          </Text>
          <dl className="mt-3 flex flex-col gap-3">
            {costs.map((name) => (
              // eslint-disable-next-line security/detect-object-injection -- one of three names
              <Known key={name} name={`insurance.${name}`} value={plan[name]} />
            ))}
          </dl>
        </Card>
      ) : null}
      <Actions id={plan.id} />
    </>
  );
}

function Known({
  name,
  value,
  large = false,
}: {
  name: CopyKey;
  value: string | null;
  large?: boolean;
}) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", name)}</dt>
      {/* A browser that translates the page must not change a number or a name. */}
      <dd
        translate="no"
        className={`whitespace-pre-wrap [overflow-wrap:anywhere] ${
          large ? "text-3xl font-semibold tracking-wide" : "text-xl font-medium"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

function Phone({ name, phone }: { name: CopyKey; phone: string }) {
  const number = dialable(phone);
  return (
    <div>
      <dt className="text-sm text-ink-600">{t("en", name)}</dt>
      <dd translate="no" className="text-xl font-medium [overflow-wrap:anywhere]">
        {number ? (
          <a href={`tel:${number}`} className="inline-flex min-h-11 items-center underline">
            {phone}
          </a>
        ) : (
          phone
        )}
      </dd>
    </div>
  );
}

function Actions({ id }: { id: string }) {
  const router = useRouter();
  const { tell, isHere } = useSaving(`page:${planKey(id)}`);
  const [, , forget] = useDraft<unknown>(planKey(id), null);

  async function onRemove() {
    try {
      await api.deleteInsurancePlan(id);
    } catch (err) {
      // Then it is what they wanted, such as after an answer that was lost.
      if (!isNotFound(err)) throw err;
    }
    forget();
    tell({ text: t("en", "left.removal.done") });
    if (isHere()) router.replace(PLANS);
  }

  return (
    <div className="mt-6 flex flex-wrap gap-3">
      <Link href={editPlanPage(id)} className={SECOND_LINK}>
        {t("en", "insurance.change")}
      </Link>
      <AskFirst
        open={t("en", "record.remove")}
        title={t("en", "insurance.removeTitle")}
        yes={t("en", "record.removeYes")}
        no={t("en", "record.removeNo")}
        failed={t("en", "record.removeFailed")}
        onYes={onRemove}
      >
        <Text>{t("en", "insurance.removeAbout")}</Text>
      </AskFirst>
    </div>
  );
}
