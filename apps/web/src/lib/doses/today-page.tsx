"use client";

import { t } from "@familia/copy";
import { type DayMedication, dayOfDose } from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useId, type ReactNode } from "react";

import { api } from "@/lib/api";
import { MAIN_LINK, SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { DoseList } from "@/lib/doses/dose-row";
import { useToday } from "@/lib/doses/use-doses";
import { useSave } from "@/lib/doses/use-save";
import {
  dayInWords,
  needsRefillSoon,
  refillInWords,
  scheduleInWords,
  shownIn,
  zoneHere,
} from "@/lib/doses/words";
import { LoadFailed } from "@/lib/load-failed";
import { GO_ON, Icon, KindHead } from "@/lib/record-looks";
import { newPage } from "@/lib/records/kinds";
import { Said } from "@/lib/said";
import { MINUTE } from "@/lib/saving";

const PAGE = "/records/doses";

/** What to take today, with a tap to mark it. */
export function TodayPage() {
  const { locale, day } = useDates();
  const { loaded, failed, load } = useToday();
  const current = loaded?.medications.filter(({ isCurrent }) => isCurrent) ?? [];
  const asNeeded = current.filter(({ schedule }) => schedule?.kind === "as_needed");
  const soon = current.filter(needsRefillSoon);

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind="medications">
        <Heading level={1} tabIndex={-1} className="outline-none">
          {t("en", "doses.title")}
        </Heading>
        {loaded ? (
          <Text emphasis="secondary" className="mt-1">
            {dayInWords(locale, dayOfDose(loaded.now))}
          </Text>
        ) : null}
      </KindHead>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "doses.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!loaded ? (
        failed ? null : (
          <Text emphasis="secondary" className="mt-6">
            {t("en", "state.loading")}
          </Text>
        )
      ) : (
        <>
          {loaded.doses.length > 0 ? (
            <Card className="mt-6 !p-0">
              <DoseList
                doses={loaded.doses}
                medications={loaded.medications}
                page={PAGE}
                reload={load}
              />
            </Card>
          ) : (
            <Text className="mt-6">
              {t("en", current.length > 0 ? "doses.none" : "doses.noMedications")}
            </Text>
          )}
          {current.length === 0 ? (
            <Link href={newPage("medications")} className={`mt-4 ${MAIN_LINK}`}>
              {t("en", "medications.add")}
            </Link>
          ) : null}
          {asNeeded.length > 0 ? (
            <Part title={t("en", "doses.asNeeded")}>
              {asNeeded.map((medication) => (
                <li key={medication.id} className="px-4 py-3">
                  <AsNeeded medication={medication} reload={load} />
                </li>
              ))}
            </Part>
          ) : null}
          {soon.length > 0 ? (
            <Part title={t("en", "doses.refillSoon")}>
              {soon.map((medication) => (
                <li key={medication.id} className="px-4 py-3 [overflow-wrap:anywhere]">
                  <span className="block font-medium">{shownIn(medication, day).label}</span>
                  {medication.refill ? refillInWords(locale, medication.refill) : null}
                </li>
              ))}
            </Part>
          ) : null}
          {current.length > 0 ? (
            <Part title={t("en", "doses.mine")}>
              {current.map((medication) => (
                <li key={medication.id}>
                  <Medication medication={medication} />
                </li>
              ))}
            </Part>
          ) : null}
        </>
      )}
      <Text emphasis="secondary" className="mt-6 text-sm">
        {t("en", "doses.note")}
      </Text>
      <Link
        href="/records/doses/history"
        className="mt-4 inline-flex min-h-11 items-center underline"
      >
        {t("en", "doses.past.title")}
      </Link>
    </main>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-8">
      <Heading level={2} id={id} className="!text-xl">
        {title}
      </Heading>
      <Card className="mt-2 !p-0">
        <ul className="divide-y divide-ink-200">{children}</ul>
      </Card>
    </section>
  );
}

function AsNeeded({
  medication,
  reload,
}: {
  medication: DayMedication;
  reload: () => Promise<void>;
}) {
  const { day } = useDates();
  const { id } = medication;
  const { busy, said, save, area, draftIdOfSame } = useSave(`as-needed:${id}`, PAGE, reload);
  const { name, about, label } = shownIn(medication, day);

  const take = () =>
    save(
      () =>
        api.markDose({
          medicationId: id,
          // If the answer got lost, the next try soon after is the same one.
          draftId: draftIdOfSame(id, 5 * MINUTE),
          timeZone: zoneHere(),
        }),
      t("en", "state.saved"),
    );
  return (
    <div ref={area} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="min-w-0 [overflow-wrap:anywhere]">
        <span className="font-medium">{name}</span>
        {about ? <span className="block text-sm text-ink-600">{about}</span> : null}
      </p>
      <button
        type="button"
        {...(said ? {} : { "data-focus": true })}
        disabled={busy}
        onClick={() => void take()}
        aria-label={t("en", "doses.asNeeded.now.label", { name: label })}
        className={SECOND_BUTTON}
      >
        {t("en", "doses.asNeeded.now")}
      </button>
      {said ? (
        <div className="w-full">
          <Said failed={said.failed} className="">
            {said.text}
          </Said>
        </div>
      ) : null}
    </div>
  );
}

function Medication({ medication }: { medication: DayMedication }) {
  const { locale, day } = useDates();
  const { schedule, refill } = medication;
  const { name, about } = shownIn(medication, day);
  return (
    <Link
      href={`/records/doses/${medication.id}`}
      className="flex items-center justify-between gap-3 px-4 py-3 -outline-offset-4 hover:bg-ink-50"
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <span className="block text-lg font-medium">{name}</span>
        {about ? <span className="block text-sm text-ink-600">{about}</span> : null}
        <span className="block">{scheduleInWords(locale, schedule)}</span>
        {refill ? (
          <span className="block text-sm text-ink-600">{refillInWords(locale, refill)}</span>
        ) : null}
      </span>
      <Icon lines={GO_ON} className="text-ink-400" />
    </Link>
  );
}
