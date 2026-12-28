"use client";

import { t } from "@familia/copy";
import {
  type CheckIn,
  countDays,
  daysBefore,
  type JournalSummary,
  summarizeCheckIns,
} from "@familia/domain";
import { Card, Heading, Text } from "@familia/ui-web";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { api } from "@/lib/api";
import { SECOND_BUTTON } from "@/lib/buttons";
import { beginOf, dayOf, nameOf, symptomInWords } from "@/lib/check-ins/answers";
import { useDates } from "@/lib/dates";
import { Field, type FieldProblem, findHalfFilled, goToProblem } from "@/lib/field";
import { LoadFailed } from "@/lib/load-failed";
import { TapChoice } from "@/lib/tap-choice";

const LENGTHS = [7, 14, 30, 90];
const MOST_DAYS = 366;
/** As many as the API gives in one answer. */
const AT_ONCE = 200;

/** Two calendar days, as "2026-12-28". Both are in it. */
type Period = { first: string; last: string };

const lastDays = (count: number): Period => {
  const today = dayOf(new Date());
  return { first: daysBefore(today, count - 1), last: today };
};

async function loadPeriod({ first, last }: Period): Promise<CheckIn[]> {
  const from = beginOf(first).toISOString();
  let until = new Date(beginOf(daysBefore(last, -1)).getTime() - 1).toISOString();
  const all = new Map<string, CheckIn>();
  for (;;) {
    const found = await api.listCheckIns(AT_ONCE, { from, until });
    const before = all.size;
    for (const one of found) all.set(one.id, one);
    const oldest = found.at(-1);
    if (!oldest || found.length < AT_ONCE || all.size === before) return [...all.values()];
    // With that one again, because another can be of the same moment.
    until = oldest.scoredAt;
  }
}

/** What the person's check-ins say about a period that they choose. Only on this page. */
export function Summary() {
  const [chosen, setChosen] = useState<number | "dates">(14);
  const [period, setPeriod] = useState<Period | null>(() => lastDays(14));

  return (
    <Card className="mt-6">
      <Heading level={2}>{t("en", "journal.summary")}</Heading>
      <Text emphasis="secondary" className="mt-1">
        {t("en", "journal.summary.intro")}
      </Text>
      <p id="period-label" className="mt-4 font-medium">
        {t("en", "journal.summary.period")}
      </p>
      <div role="radiogroup" aria-labelledby="period-label" className="mt-2 flex flex-wrap gap-2">
        {LENGTHS.map((count) => (
          <TapChoice
            key={count}
            name="period"
            isChosen={chosen === count}
            onChoose={() => {
              setChosen(count);
              setPeriod(lastDays(count));
            }}
          >
            {t("en", "journal.summary.last", { count })}
          </TapChoice>
        ))}
        <TapChoice
          name="period"
          isChosen={chosen === "dates"}
          onChoose={() => {
            setChosen("dates");
            setPeriod(null);
          }}
        >
          {t("en", "journal.summary.choose")}
        </TapChoice>
      </div>
      {chosen === "dates" ? <OwnDates onChoose={setPeriod} /> : null}
      {/* Always there, so that a screen reader says what comes into it. */}
      <div aria-live="polite" className="mt-4">
        {period ? <Counted key={`${period.first} ${period.last}`} period={period} /> : null}
      </div>
    </Card>
  );
}

/** Two dates of their own. */
function OwnDates({ onChoose }: { onChoose: (period: Period | null) => void }) {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [problem, setProblem] = useState<FieldProblem | null>(null);
  const today = dayOf(new Date());

  function whatIsWrong(form: HTMLFormElement): FieldProblem | null {
    const half = findHalfFilled(form);
    if (half) return half;
    const wrong = (id: string, message: string) => ({ id, message });
    for (const [id, value] of [
      ["first-day", first],
      ["last-day", last],
    ] as const) {
      if (!value) return wrong(id, t("en", "journal.summary.needed"));
      if (value > today) return wrong(id, t("en", "date.future"));
    }
    const days = countDays(first, last);
    if (days < 1) return wrong("last-day", t("en", "journal.summary.swapped"));
    if (days > MOST_DAYS) {
      return wrong("first-day", t("en", "journal.summary.tooLong", { most: MOST_DAYS }));
    }
    return null;
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found = whatIsWrong(e.currentTarget);
    flushSync(() => setProblem(found));
    if (found) return goToProblem(found);
    onChoose({ first, last });
  }

  // What was counted is about other days than these.
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setProblem(null);
    onChoose(null);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="mt-4 flex flex-col gap-4">
      <Field
        id="first-day"
        type="date"
        max={today}
        label={t("en", "journal.summary.first")}
        value={first}
        onChange={change(setFirst)}
        problem={problem}
      />
      <Field
        id="last-day"
        type="date"
        max={today}
        label={t("en", "journal.summary.end")}
        value={last}
        onChange={change(setLast)}
        problem={problem}
      />
      <button type="submit" className={`self-start ${SECOND_BUTTON}`}>
        {t("en", "journal.summary.show")}
      </button>
    </form>
  );
}

function Counted({ period }: { period: Period }) {
  const { day } = useDates();
  const [found, setFound] = useState<JournalSummary | "loading" | "failed">("loading");
  const { first, last } = period;

  useEffect(() => {
    if (found !== "loading") return;
    let isOver = false;
    loadPeriod({ first, last })
      .then((all) => summarizeCheckIns(all, dayOf))
      .catch(() => "failed" as const)
      .then((now) => {
        if (!isOver) setFound(now);
      });
    return () => {
      isOver = true;
    };
  }, [found, first, last]);

  if (found === "loading") return <Text emphasis="secondary">{t("en", "state.loading")}</Text>;
  if (found === "failed") {
    return (
      <LoadFailed message={t("en", "journal.loadFailed")} onRetry={() => setFound("loading")} />
    );
  }
  const inWords = (date: string) => day(beginOf(date).toISOString());
  return (
    <>
      <Text emphasis="secondary" className="text-sm">
        {t("en", "journal.summary.range", { first: inWords(first), last: inWords(last) })}
      </Text>
      <Sentences found={found} days={countDays(first, last)} />
    </>
  );
}

function Sentences({ found, days: count }: { found: JournalSummary; days: number }) {
  if (found.checkInDays === 0) {
    return <Text className="mt-2">{t("en", "journal.summary.nothing")}</Text>;
  }
  const period =
    count === 1 ? t("en", "journal.summary.oneDay") : t("en", "journal.summary.days", { count });
  const { checkInDays, noteDays, questions, symptoms } = found;
  const lines: ReactNode[] = [
    t("en", "journal.summary.checkIns", { days: checkInDays, period }),
    ...(questions.some(({ question }) => question === "pain")
      ? []
      : [t("en", "journal.summary.noPain")]),
    ...questions.map(({ question, ...said }) =>
      question === "pain"
        ? t("en", "journal.summary.pain", { ...said, period })
        : t("en", "journal.summary.scale", { question: nameOf(question), ...said, period }),
    ),
    ...symptoms.map(({ name, days }) =>
      t("en", "journal.summary.symptom", { symptom: symptomInWords(name), days, period }),
    ),
    ...(noteDays > 0 ? [t("en", "journal.summary.notes", { days: noteDays, period })] : []),
  ];
  return (
    <>
      <ul className="mt-2 space-y-2 [overflow-wrap:anywhere]">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      <Text emphasis="secondary" className="mt-3 text-sm">
        {t("en", "journal.summary.gaps")}
      </Text>
    </>
  );
}
