"use client";

import { t } from "@familia/copy";
import {
  type Cycle,
  type CycleCalendar,
  LONGEST_CYCLE_USED,
  SHORTEST_CYCLE_USED,
  summarizeCycles,
} from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import Link from "next/link";

import { Estimates, useDayInWords } from "@/lib/cycle/estimates";
import { useCycle } from "@/lib/cycle/use-cycle";
import { LoadFailed } from "@/lib/load-failed";
import { todayHere } from "@/lib/records/dates";

/** "28 days" */
const lengthOf = (days: number) =>
  days === 1 ? t("en", "cycle.past.oneDay") : t("en", "cycle.past.days", { count: days });

/** Why a cycle is not used. It says nothing about the person. */
const NOTES = {
  long: t("en", "cycle.past.long", { days: LONGEST_CYCLE_USED }),
  short: t("en", "cycle.past.short", { days: SHORTEST_CYCLE_USED }),
  after_short: t("en", "cycle.past.afterShort"),
} satisfies Record<NonNullable<Cycle["leftOut"]>, string>;

export default function PastCyclesPage() {
  const { calendar, failed, load } = useCycle();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Link href="/cycle" className="inline-flex min-h-11 items-center underline">
        {t("en", "cycle.past.back")}
      </Link>
      <Heading level={1}>{t("en", "cycle.past.title")}</Heading>
      {failed ? (
        <LoadFailed
          className="mt-6"
          message={t("en", "cycle.loadFailed")}
          onRetry={() => void load()}
        />
      ) : !calendar ? (
        <Text className="mt-6">{t("en", "state.loading")}</Text>
      ) : calendar.on ? (
        <Past calendar={calendar} />
      ) : (
        <Text className="mt-6">{t("en", "cycle.past.off")}</Text>
      )}
    </main>
  );
}

function Fact({ name, value, more }: { name: string; value: string; more?: string | null }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3">
      <dt>{name}</dt>
      <dd className="font-medium">
        {value}
        {more ? <span className="block text-sm font-normal text-ink-600">{more}</span> : null}
      </dd>
    </div>
  );
}

function Past({ calendar }: { calendar: CycleCalendar }) {
  const inWords = useDayInWords();
  const { lastStart, cycles, usual, estimate } = summarizeCycles(calendar.days, todayHere());
  const notYet = t("en", "cycle.past.notYet");
  return (
    <>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "cycle.past.explained")}
      </Text>
      <Card className="mt-6 !p-0">
        <dl className="divide-y divide-ink-200">
          <Fact
            name={t("en", "cycle.past.usualCycle")}
            value={usual ? lengthOf(usual.cycleDays) : notYet}
            more={
              usual && usual.shortest !== usual.longest
                ? t("en", "cycle.past.between", {
                    shortest: usual.shortest,
                    longest: usual.longest,
                  })
                : null
            }
          />
          <Fact
            name={t("en", "cycle.past.usualPeriod")}
            value={usual ? lengthOf(usual.periodDays) : notYet}
          />
          <Fact
            name={t("en", "cycle.past.lastStart")}
            value={lastStart ? inWords(lastStart) : t("en", "cycle.past.noPeriod")}
          />
        </dl>
      </Card>
      {usual ? (
        <Text emphasis="secondary" className="mt-3 text-sm">
          {t("en", "cycle.past.how")}
        </Text>
      ) : null}

      <Heading level={2} className="mb-3 mt-8">
        {t("en", "cycle.past.list")}
      </Heading>
      {cycles.length === 0 ? (
        <Text>{t("en", "cycle.past.none")}</Text>
      ) : (
        <Card className="!p-0">
          <ul className="divide-y divide-ink-200">
            {[...cycles].reverse().map(({ start, end, days, periodDays, leftOut }) => (
              <li key={start} className="px-4 py-3">
                <span className="block font-medium">
                  {t("en", "cycle.past.range", { start: inWords(start), end: inWords(end) })}
                </span>
                {t("en", "cycle.past.lengths", {
                  cycle: lengthOf(days),
                  period: lengthOf(periodDays),
                })}
                {leftOut ? (
                  // eslint-disable-next-line security/detect-object-injection -- one of three names
                  <span className="block text-sm text-ink-600">{NOTES[leftOut]}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Heading level={2} className="mb-3 mt-8">
        {t("en", "cycle.estimates")}
      </Heading>
      <Card>
        <Estimates estimate={estimate} />
      </Card>
    </>
  );
}
