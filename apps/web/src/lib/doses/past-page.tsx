"use client";

import { t } from "@familia/copy";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";
import { useRef, useState } from "react";

import { SECOND_BUTTON } from "@/lib/buttons";
import { useDates } from "@/lib/dates";
import { DoseList } from "@/lib/doses/dose-row";
import { usePastDoses } from "@/lib/doses/use-doses";
import { dayInWords } from "@/lib/doses/words";
import { LoadFailed } from "@/lib/load-failed";
import { KindHead } from "@/lib/record-looks";

/** What was marked on each day. Never a score, and never that a dose was missed. */
export function PastPage() {
  const { locale } = useDates();
  const [until, setUntil] = useState<string>();
  const { loaded, failed, load } = usePastDoses(until);
  const top = useRef<HTMLDivElement>(null);

  function show(day: string | undefined) {
    setUntil(day);
    // The button may be gone, and other days are above it.
    top.current?.focus();
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <KindHead kind="medications">
        <Heading level={1} tabIndex={-1} className="outline-none">
          {t("en", "doses.past.title")}
        </Heading>
        <Text emphasis="secondary" className="mt-1">
          {t("en", "doses.past.intro")}
        </Text>
      </KindHead>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "doses.loadFailed")}
          onRetry={() => void load()}
        />
      ) : null}
      {!loaded && !failed ? (
        <Text emphasis="secondary" className="mt-6">
          {t("en", "state.loading")}
        </Text>
      ) : null}
      {loaded?.days.length === 0 ? (
        <Text className="mt-6">{t("en", "doses.past.none")}</Text>
      ) : null}
      <div ref={top} tabIndex={-1} className="outline-none">
        {loaded?.days.map(({ day, doses }) => (
          <section key={day} aria-labelledby={`day-${day}`} className="mt-6">
            <Heading level={2} id={`day-${day}`} className="!text-xl">
              {dayInWords(locale, day)}
            </Heading>
            <Card className="mt-2 !p-0">
              <DoseList
                doses={doses}
                medications={loaded.medications}
                page="/records/doses/history"
                reload={load}
              />
            </Card>
          </section>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        {loaded?.olderUntil ? (
          <button
            type="button"
            onClick={() => show(loaded.olderUntil ?? undefined)}
            className={SECOND_BUTTON}
          >
            {t("en", "doses.past.older")}
          </button>
        ) : null}
        {until ? (
          <button type="button" onClick={() => show(undefined)} className={SECOND_BUTTON}>
            {t("en", "doses.past.newest")}
          </button>
        ) : null}
      </div>
      <Link href="/records/doses" className="mt-4 inline-flex min-h-11 items-center underline">
        {t("en", "doses.title")}
      </Link>
    </main>
  );
}
