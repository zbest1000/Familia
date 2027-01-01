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
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useLocale } from "../../lib/signed-in";
import {
  Button,
  DateField,
  Fact,
  Facts,
  Filters,
  Fold,
  IntoView,
  Lead,
  Loading,
  Part,
  Text,
  useLoad,
  usePage,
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
  /** How often they asked for dates of their own. */
  const [asked, setAsked] = useState(0);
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
      <View>
        {/* The fold closes, so the page gets shorter and would stand somewhere below the answer. It
          goes to the dates that they chose, with what they asked for below them. */}
        {own ? (
          <View style={styles.top}>
            <IntoView key={asked}>{null}</IntoView>
          </View>
        ) : null}
        <Fold
          title={t("en", "phone.day.ownDates")}
          summary={own ? rangeInWords(locale, own) : undefined}
          isOpen={isChoosing}
          onOpen={setChoosing}
        >
          <OwnDates
            onChoose={(chosen) => {
              setOwn(chosen);
              setAsked(asked + 1);
              // So that what they asked for is seen, and not what they typed.
              setChoosing(false);
            }}
          />
        </Fold>
      </View>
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

type Wrong = {
  first: string | null;
  last: string | null;
  /** Each can be right, but not both together. Then another one of them can repair it. */
  isPair?: boolean;
};

/** What can't be right with one date of a period that is over, or null. */
function whyWrongDay(date: DateParts): string | null {
  const written = writtenParts(date);
  if (!written) return t("en", "phone.day.dateNeeded");
  const wrong = whyWrongDate(date, { needsDay: true });
  return wrong ?? (written > todayHere() ? t("en", "date.future") : null);
}

/** What can't be right with two dates of their own, at once for both, or null. */
export function whyWrongPeriod(first: DateParts, last: DateParts): Wrong | null {
  const wrong = { first: whyWrongDay(first), last: whyWrongDay(last) };
  if (wrong.first || wrong.last) return wrong;
  const days = countDays(writtenParts(first), writtenParts(last));
  if (days < 1) return { first: null, last: t("en", "journal.summary.swapped"), isPair: true };
  if (days <= MOST_DAYS) return null;
  const tooLong = t("en", "journal.summary.tooLong", { most: MOST_DAYS });
  return { first: tooLong, last: null, isPair: true };
}

const FIELDS = { first: "summary:first", last: "summary:last" } as const;

/** Two dates of their own. */
function OwnDates({ onChoose }: { onChoose: (period: Period) => void }) {
  const { showField } = usePage();
  const [first, setFirst] = useState(NO_DATE);
  const [last, setLast] = useState(NO_DATE);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  /** They asked for it, and something is wrong: the page goes to the first of that, once. */
  const isAsked = useRef(false);
  useEffect(() => {
    if (!isAsked.current || !wrong) return;
    isAsked.current = false;
    const field = wrong.first ? "first" : "last";
    // eslint-disable-next-line security/detect-object-injection -- one of two names
    showField(FIELDS[field], wrong[field] ?? "");
  }, [wrong, showField]);

  const change =
    (field: "first" | "last", set: (value: DateParts) => void) => (value: DateParts) => {
      set(value);
      setWrong((now) => (now && !now.isPair ? { ...now, [field]: null } : null));
    };
  function onShow() {
    const found = whyWrongPeriod(first, last);
    isAsked.current = found !== null;
    setWrong(found);
    const [from, to] = [wholeDay(first), wholeDay(last)];
    if (!found && from && to) onChoose({ first: from, last: to });
  }

  return (
    <>
      <DateField
        label={t("en", "journal.summary.first")}
        value={first}
        onChange={change("first", setFirst)}
        problem={wrong?.first}
        name={FIELDS.first}
        needsDay
      />
      <DateField
        label={t("en", "journal.summary.end")}
        value={last}
        onChange={change("last", setLast)}
        problem={wrong?.last}
        name={FIELDS.last}
        needsDay
      />
      <Button look="second" label={t("en", "journal.summary.show")} onPress={onShow} />
    </>
  );
}

function Counted({ period }: { period: Period }) {
  const loaded = useLoad(
    async () => summarizeCheckIns(await loadPeriod(period), dayOf),
    t("en", "phone.day.checkInsFailed"),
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
              lowest === highest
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
  top: { position: "absolute", top: 0, left: 0 },
  counted: { gap: space.s4, paddingTop: space.s2 },
  about: { gap: space.s2 },
});
