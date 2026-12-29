import { t } from "@familia/copy";
import {
  countDays,
  type DateParts,
  daysBefore,
  type JournalSummary,
  NO_DATE,
  summarizeCheckIns,
  todayHere,
  writtenParts,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { useLocale } from "../../lib/signed-in";
import {
  Button,
  Card,
  DateField,
  Heading,
  OneChoice,
  Text,
  useLoad,
  WhenLoaded,
  wholeDay,
  whyWrongDate,
} from "../../ui";
import { dayInWords } from "../daily/words";

import { nameOf, symptomInWords } from "./answers";
import { dayOf, loadPeriod, type Period } from "./load";

const LENGTHS = [7, 14, 30, 90];
const MOST_DAYS = 366;

const lastDays = (count: number): Period => {
  const today = todayHere();
  return { first: daysBefore(today, count - 1), last: today };
};

/** What the person's check-ins say about a period that they choose. Only on this screen. */
export function Summary() {
  const [chosen, setChosen] = useState<number | "dates">(14);
  const [own, setOwn] = useState<Period | null>(null);
  // From the day that it is now: the screen may be there since yesterday.
  const period = chosen === "dates" ? own : lastDays(chosen);
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "journal.summary")}</Heading>
      <Text emphasis="secondary">{t("en", "journal.summary.intro")}</Text>
      <OneChoice<number | "dates">
        label={t("en", "journal.summary.period")}
        choices={[
          ...LENGTHS.map((count) => ({
            value: count,
            label: t("en", "journal.summary.last", { count }),
          })),
          { value: "dates", label: t("en", "journal.summary.choose") },
        ]}
        value={chosen}
        onChange={(value) => {
          if (value === undefined) return;
          setChosen(value);
          setOwn(null);
        }}
        needed
      />
      {chosen === "dates" ? <OwnDates onChoose={setOwn} /> : null}
      <View accessibilityLiveRegion="polite" style={styles.lines}>
        {period ? <Counted key={`${period.first} ${period.last}`} period={period} /> : null}
      </View>
    </Card>
  );
}

type Wrong = { field: "first" | "last"; message: string };

/** What can't be right with two dates of their own, or null. */
export function whyWrongPeriod(first: DateParts, last: DateParts): Wrong | null {
  for (const [field, date] of [
    ["first", first],
    ["last", last],
  ] as const) {
    if (!writtenParts(date)) return { field, message: t("en", "journal.summary.needed") };
    const wrong = whyWrongDate(date, { needsDay: true });
    if (wrong) return { field, message: wrong };
    if (writtenParts(date) > todayHere()) return { field, message: t("en", "date.future") };
  }
  const days = countDays(writtenParts(first), writtenParts(last));
  if (days < 1) return { field: "last", message: t("en", "journal.summary.swapped") };
  if (days <= MOST_DAYS) return null;
  return { field: "first", message: t("en", "journal.summary.tooLong", { most: MOST_DAYS }) };
}

/** Two dates of their own. */
function OwnDates({ onChoose }: { onChoose: (period: Period | null) => void }) {
  const [first, setFirst] = useState(NO_DATE);
  const [last, setLast] = useState(NO_DATE);
  const [wrong, setWrong] = useState<Wrong | null>(null);

  // What was counted is about other days than these.
  const change = (set: (value: DateParts) => void) => (value: DateParts) => {
    set(value);
    setWrong(null);
    onChoose(null);
  };
  function onShow() {
    const found = whyWrongPeriod(first, last);
    setWrong(found);
    const [from, to] = [wholeDay(first), wholeDay(last)];
    if (!found && from && to) onChoose({ first: from, last: to });
  }

  return (
    <>
      <DateField
        label={t("en", "journal.summary.first")}
        value={first}
        onChange={change(setFirst)}
        problem={wrong?.field === "first" ? wrong.message : null}
        needsDay
      />
      <DateField
        label={t("en", "journal.summary.end")}
        value={last}
        onChange={change(setLast)}
        problem={wrong?.field === "last" ? wrong.message : null}
        needsDay
      />
      <Button look="second" label={t("en", "journal.summary.show")} onPress={onShow} />
    </>
  );
}

function Counted({ period }: { period: Period }) {
  const locale = useLocale();
  const { first, last } = period;
  const loaded = useLoad(
    async () => summarizeCheckIns(await loadPeriod(period), dayOf),
    t("en", "journal.loadFailed"),
  );
  return (
    <WhenLoaded of={loaded}>
      {(found) => (
        <>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "journal.summary.range", {
              first: dayInWords(locale, first),
              last: dayInWords(locale, last),
            })}
          </Text>
          {sentencesOf(found, countDays(first, last)).map((line) => (
            <Text key={line}>{line}</Text>
          ))}
          {found.checkInDays > 0 ? (
            <Text variant="bodySmall" emphasis="secondary">
              {t("en", "journal.summary.gaps")}
            </Text>
          ) : null}
        </>
      )}
    </WhenLoaded>
  );
}

/** It counts and quotes, and never says what an answer means. */
export function sentencesOf(found: JournalSummary, count: number): string[] {
  const { checkInDays, noteDays, questions, symptoms } = found;
  if (checkInDays === 0) return [t("en", "journal.summary.nothing")];
  const period =
    count === 1 ? t("en", "journal.summary.oneDay") : t("en", "journal.summary.days", { count });
  return [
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
}

const styles = StyleSheet.create({ card: { gap: space.s4 }, lines: { gap: space.s2 } });
