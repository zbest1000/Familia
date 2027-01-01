import { t, type CopyKey } from "@familia/copy";
import { shiftMonth, weeksOfMonth, type CycleDay, type CycleEstimate } from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useRef, type RefObject } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { useLocale, useMe } from "../../lib/signed-in";
import {
  DayCell,
  fitsWeek,
  Heading,
  Meaning,
  MonthHead,
  Row,
  Rows,
  Text,
  ToToday,
  useLargeText,
  usePage as useParts,
  Week,
  Weekdays,
  Weeks,
  type DayLook,
} from "../../ui";

import { hasNote, looksOf, marksOf, placeOf, weekStartIn, type Look } from "./month-looks";
import { say } from "./parts/use-page";

type Props = {
  month: string;
  onMonth: (month: string) => void;
  today: string;
  days: readonly CycleDay[];
  /** With `fertile` only where that may be shown. */
  estimate: CycleEstimate | null;
  /** The dates with something that is not saved. */
  unsaved: readonly string[];
  onOpen: (day: string) => void;
  /** What stands above it: the estimate, and which days are not saved. */
  lead: RefObject<View | null>;
  notSaved: RefObject<View | null>;
};

/** One day, as it is drawn and as it is said. */
type Shown = {
  day: string;
  name: string;
  marks: string[];
  looks: Look[];
  hasDot: boolean;
  isUnsaved: boolean;
};

/**
 * A month in weeks. If the text of the phone is so large that seven days don't fit beside each
 * other, it is a list. Days to come can't be opened: nobody knows yet how they will be.
 */
export function Month({
  month,
  onMonth,
  today,
  days,
  estimate,
  unsaved,
  onOpen,
  lead,
  notSaved,
}: Props) {
  const locale = useLocale();
  const { country } = useMe();
  const { width, fontScale } = useWindowDimensions();
  const isLarge = useLargeText();
  const inUtc = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    return (day: string) => format.format(new Date(`${day}T00:00:00.000Z`));
  };
  const titleOf = (one: string) => inUtc({ month: "long", year: "numeric" })(`${one}-01`);
  // With the day of the week, which a screen reader can't tell from the place in the grid.
  const nameOf = inUtc({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const entries = new Map(days.map((day) => [day.date, day]));

  function shownAs(day: string): Shown {
    const entry = entries.get(day);
    const looks = looksOf(day, entry, estimate);
    const hasDot = hasNote(entry);
    const isUnsaved = unsaved.includes(day);
    const marks = marksOf(looks, {
      isToday: day === today,
      hasDot,
      isUnsaved,
    });
    return {
      day,
      name: nameOf(day),
      marks: marks.map((mark) => t("en", mark)),
      looks,
      hasDot,
      isUnsaved,
    };
  }
  function goTo(next: string) {
    onMonth(next);
    say(titleOf(next));
  }

  // On a small phone, what stands above the days would leave today below the button.
  const weekOfToday = useRef<View>(null);
  const legend = useRef<View>(null);
  const { opensWith } = useParts();
  const name = useRef<View>(null);
  useEffect(
    () => opensWith({ first: weekOfToday, last: legend, starts: [lead, name], notPast: notSaved }),
    [opensWith, lead, notSaved],
  );

  const thisMonth = today.slice(0, 7);
  const isHere = month === thisMonth;
  const start = weekStartIn(country);
  const weeks = weeksOfMonth(month, start).map((week) => week.map((day) => day && shownAs(day)));
  const shown = weeks.flat().filter((day): day is Shown => !!day);
  const back = isHere
    ? null
    : { label: t("en", "phone.body.goToday"), onPress: () => goTo(thisMonth) };
  return (
    <View>
      <View ref={name} collapsable={false}>
        <MonthHead
          title={titleOf(month)}
          before={{
            label: t("en", "cycle.month.before"),
            onPress: () => goTo(shiftMonth(month, -1)),
          }}
          after={{ label: t("en", "cycle.month.after"), onPress: () => goTo(shiftMonth(month, 1)) }}
          today={back}
          note={t("en", "phone.body.tapDay")}
        />
      </View>
      {fitsWeek(width, fontScale) ? (
        <View style={styles.month}>
          <View style={styles.grid}>
            <Weekdays names={weekdayNames(start, inUtc({ weekday: "narrow" }))} />
            <Weeks
              below={
                <View ref={legend} collapsable={false}>
                  <Legend days={shown} isHere={isHere} />
                </View>
              }
            >
              {weeks.map((week, at) => (
                <View
                  key={at}
                  collapsable={false}
                  {...(week.some((one) => one && one.day === today) && { ref: weekOfToday })}
                >
                  <Days days={week} {...{ today, onOpen }} />
                </View>
              ))}
            </Weeks>
          </View>
          <ToToday today={back} />
          {isHere && isLarge ? (
            <Text variant="bodySmall" emphasis="secondary" style={styles.hint}>
              {t("en", "phone.body.tapDay")}
            </Text>
          ) : null}
        </View>
      ) : (
        <View style={styles.month}>
          <DayList days={shown.filter(({ day }) => day <= today).reverse()} onOpen={onOpen} />
        </View>
      )}
    </View>
  );
}

const weekdayNames = (start: number, nameOf: (day: string) => string): string[] =>
  // 4 January 1970 was a Sunday.
  Array.from({ length: 7 }, (_, at) =>
    nameOf(`1970-01-${String(4 + start + at).padStart(2, "0")}`),
  );

/** One week. */
function Days({
  days,
  today,
  onOpen,
}: {
  days: readonly (Shown | null | "")[];
  today: string;
  onOpen: (day: string) => void;
}) {
  const isPeriod = (one: Shown | null | "" | undefined) => !!one && one.looks.includes("period");
  return (
    <Week>
      {days.map((one, at) =>
        one ? (
          <DayCell
            key={one.day}
            day={Number(one.day.slice(8))}
            label={[one.name, ...one.marks].join(", ")}
            look={{
              period: isPeriod(one)
                ? placeOf(at > 0 && isPeriod(days[at - 1]), isPeriod(days[at + 1]))
                : undefined,
              estimated: one.looks.includes("estimatedPeriod"),
              fertile: one.looks.includes("fertile"),
              hasNote: one.hasDot,
              isUnsaved: one.isUnsaved,
              isToday: one.day === today,
              isToCome: one.day > today,
            }}
            onPress={one.day > today ? undefined : () => onOpen(one.day)}
          />
        ) : (
          <DayCell key={at} day={null} />
        ),
      )}
    </Week>
  );
}

/** The same in rows, in words. Without the days to come: the estimate is in words above. */
function DayList({ days, onOpen }: { days: Shown[]; onOpen: (day: string) => void }) {
  if (days.length === 0) return <Text>{t("en", "phone.body.noDays")}</Text>;
  return (
    <>
      <Heading level={3}>{t("en", "phone.cycle.list")}</Heading>
      <Rows>
        {days.map(({ day, name, marks }) => (
          <Row
            key={day}
            title={name}
            note={marks.join(", ") || undefined}
            onPress={() => onOpen(day)}
          />
        ))}
      </Rows>
    </>
  );
}

const Sign = ({ look, means }: { look: DayLook; means: CopyKey }) => (
  <Meaning look={look} text={t("en", means)} />
);

/** What the signs mean. Only those that are in this month. */
function Legend({ days, isHere }: { days: readonly Shown[]; isHere: boolean }) {
  const has = (look: Look) => days.some(({ looks }) => looks.includes(look));
  // One that is not saved has the hollow dot, whatever else it has.
  const hasDots = days.some(({ hasDot, isUnsaved }) => hasDot && !isUnsaved);
  const hasHollow = days.some(({ isUnsaved }) => isUnsaved);
  if (!isHere && !hasDots && !hasHollow && days.every(({ looks }) => looks.length === 0))
    return null;
  return (
    <View style={styles.legend}>
      {has("period") ? <Sign look={{ period: "alone" }} means="cycle.legend.period" /> : null}
      {isHere ? <Sign look={{ isToday: true }} means="phone.ui.today" /> : null}
      {hasDots ? <Sign look={{ hasNote: true }} means="phone.body.legend.entry" /> : null}
      {hasHollow ? <Sign look={{ isUnsaved: true }} means="cycle.day.unsaved" /> : null}
      {has("estimatedPeriod") ? (
        <Sign look={{ estimated: true }} means="cycle.legend.estimatedPeriod" />
      ) : null}
      {has("fertile") ? <Sign look={{ fertile: true }} means="cycle.legend.fertile" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Close below the head, and what the signs mean close below the days: all of it should be seen
  // at once, above the button.
  month: { marginTop: space.s2, gap: space.s3 },
  // With 8 dp at each side, so that seven days are wide enough to press. `fitsWeek` counts it.
  grid: { marginHorizontal: -space.s2 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s5, rowGap: space.s1 },
  hint: { textAlign: "center" },
});
