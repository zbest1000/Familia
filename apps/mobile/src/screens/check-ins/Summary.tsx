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
  DateField,
  Fact,
  Facts,
  Filters,
  Fold,
  Lead,
  Loading,
  Part,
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
/** While dates of their own are shown, none of them is chosen. */
const NONE = 0;
const MOST_DAYS = 366;

const lastDays = (count: number): Period => {
  const today = todayHere();
  return { first: daysBefore(today, count - 1), last: today };
};

/** What the person's check-ins say about a period that they choose. Only on this screen. */
export function Summary() {
  const locale = useLocale();
  const [length, setLength] = useState(14);
  /** Dates of their own, in place of the last days. */
  const [own, setOwn] = useState<Period | null>(null);
  const [isChoosing, setChoosing] = useState(false);
  // From the day that it is now: the screen may be there since yesterday.
  const period = own ?? lastDays(length);
  return (
    <Part title={t("en", "journal.summary")}>
      <Filters
        label={t("en", "journal.summary.period")}
        choices={LENGTHS.map((count) => ({
          value: count,
          label: t("en", "journal.summary.last", { count }),
        }))}
        value={own ? NONE : length}
        onChange={(count) => {
          setLength(count);
          setOwn(null);
        }}
      />
      <Fold
        title={t("en", "phone.day.ownDates")}
        summary={own ? rangeInWords(locale, own) : undefined}
        isOpen={isChoosing}
        onOpen={setChoosing}
      >
        <OwnDates
          onChoose={(chosen) => {
            setOwn(chosen);
            // So that what they asked for is seen, and not what they typed.
            setChoosing(false);
          }}
        />
      </Fold>
      <View accessibilityLiveRegion="polite" style={styles.counted}>
        <Counted key={`${period.first} ${period.last}`} period={period} />
      </View>
    </Part>
  );
}

const rangeInWords = (locale: string, { first, last }: Period) =>
  t("en", "journal.summary.range", {
    first: dayInWords(locale, first),
    last: dayInWords(locale, last),
  });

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
function OwnDates({ onChoose }: { onChoose: (period: Period) => void }) {
  const [first, setFirst] = useState(NO_DATE);
  const [last, setLast] = useState(NO_DATE);
  const [wrong, setWrong] = useState<Wrong | null>(null);

  const change = (set: (value: DateParts) => void) => (value: DateParts) => {
    set(value);
    setWrong(null);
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
  const loaded = useLoad(
    async () => summarizeCheckIns(await loadPeriod(period), dayOf),
    t("en", "journal.loadFailed"),
  );
  return (
    <WhenLoaded of={loaded} loading={<Loading as="number" />}>
      {(found) => (
        <>
          <Numbers found={found} period={period} />
          <View style={styles.about}>
            {found.checkInDays > 0 ? <Small>{t("en", "journal.summary.gaps")}</Small> : null}
            <Small>{t("en", "journal.summary.intro")}</Small>
          </View>
        </>
      )}
    </WhenLoaded>
  );
}

const Small = ({ children }: { children: string }) => (
  <Text variant="bodySmall" emphasis="secondary">
    {children}
  </Text>
);

/** It counts and quotes, and never says what an answer means. */
function Numbers({ found, period }: { found: JournalSummary; period: Period }) {
  const locale = useLocale();
  const { checkInDays, noteDays, questions, symptoms } = found;
  const range = rangeInWords(locale, period);
  if (checkInDays === 0) {
    return (
      <View>
        <Small>{range}</Small>
        <Text>{t("en", "journal.summary.nothing")}</Text>
      </View>
    );
  }
  const count = countDays(period.first, period.last);
  const all =
    count === 1 ? t("en", "journal.summary.oneDay") : t("en", "journal.summary.days", { count });
  const onDays = (days: number) => t("en", "phone.day.onDays", { days, period: all });
  return (
    <>
      <Lead
        above={t("en", "phone.day.checkInDays")}
        number={String(checkInDays)}
        unit={t("en", "phone.day.ofDays", { period: all })}
        below={range}
      />
      <Facts>
        {questions.some(({ question }) => question === "pain") ? null : (
          <Fact name={nameOf("pain")} value={t("en", "doses.notRecorded")} />
        )}
        {questions.map(({ question, days, lowest, highest }) => (
          <Fact
            key={question}
            name={nameOf(question)}
            value={
              question === "pain"
                ? t("en", "phone.day.highest", { highest })
                : lowest === highest
                  ? t("en", "journal.score", { value: highest })
                  : t("en", "phone.day.between", { lowest, highest })
            }
            about={onDays(days)}
          />
        ))}
        {symptoms.map(({ name, days }) => (
          <Fact key={`symptom ${name}`} name={symptomInWords(name)} value={onDays(days)} />
        ))}
        {noteDays > 0 ? <Fact name={t("en", "journal.note")} value={onDays(noteDays)} /> : null}
      </Facts>
    </>
  );
}

const styles = StyleSheet.create({
  counted: { gap: space.s4, paddingTop: space.s2 },
  about: { gap: space.s2 },
});
