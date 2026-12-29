import { t, type CopyKey } from "@familia/copy";
import { shiftMonth, weeksOfMonth, type CycleDay, type CycleEstimate } from "@familia/domain";
import { space } from "@familia/tokens";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { useLocale, useMe } from "../../lib/signed-in";
import {
  Button,
  colors,
  fitsWeek,
  Heading,
  Meaning,
  MonthHead,
  Row,
  Rows,
  Text,
  useLargeText,
  Week,
  Weekdays,
  type DayLook,
} from "../../ui";

import { hasNote, looksOf, marksOf, placeOf, weekStartIn, type Look } from "./month-looks";
import { MonthDay, useDaySize } from "./parts/MonthDay";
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
};

/** One day, as it is drawn and as it is said. */
type Shown = { day: string; name: string; marks: string[]; looks: Look[]; hasDot: boolean };

/** A month never has more, and each one has room for all of them: so nothing moves. */
const WEEKS = 6;
/** What `MonthHead` keeps free below the name of the month. */
const ROOM = 48;

/**
 * A month in weeks. If the text of the phone is so large that seven days don't fit beside each
 * other, it is a list. Days to come can't be opened: nobody knows yet how they will be.
 */
export function Month({ month, onMonth, today, days, estimate, unsaved, onOpen }: Props) {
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
    const marks = marksOf(looks, {
      isToday: day === today,
      hasDot,
      isUnsaved: unsaved.includes(day),
    });
    return { day, name: nameOf(day), marks: marks.map((mark) => t("en", mark)), looks, hasDot };
  }
  function goTo(next: string) {
    onMonth(next);
    say(titleOf(next));
  }

  const thisMonth = today.slice(0, 7);
  const isHere = month === thisMonth;
  const hint = (
    <Text variant="bodySmall" emphasis="secondary" style={styles.hint}>
      {t("en", "phone.cycle.tapDay")}
    </Text>
  );
  // As high as the higher of the two that stand here, in every month: "Go to today" with its room
  // and its line, or two lines of the hint.
  const roomHigh = Math.max(ROOM, 24 * fontScale + 17, isLarge ? 0 : 2 * 21 * fontScale);
  const start = weekStartIn(country);
  const weeks = weeksOfMonth(month, start).map((week) => week.map((day) => day && shownAs(day)));
  const shown = weeks.flat().filter((day): day is Shown => !!day);
  return (
    <View style={styles.month}>
      <View>
        <MonthHead
          // Large text would break some of the names and not others, and the arrows would move.
          title={isLarge ? titleOf(month).replace(/ (?=\S+$)/, "\n") : titleOf(month)}
          before={{
            label: t("en", "cycle.month.before"),
            onPress: () => goTo(shiftMonth(month, -1)),
          }}
          after={{ label: t("en", "cycle.month.after"), onPress: () => goTo(shiftMonth(month, 1)) }}
          // Its room would grow with large text only while the button is there.
          today={null}
        />
        <View style={[styles.room, { minHeight: roomHigh }]}>
          {isHere ? (
            !isLarge && hint
          ) : (
            <Button
              look="quiet"
              label={t("en", "phone.body.goToday")}
              onPress={() => goTo(thisMonth)}
              style={styles.center}
            />
          )}
        </View>
      </View>
      {fitsWeek(width, fontScale) ? (
        <>
          <View style={styles.grid}>
            <Weekdays names={weekdayNames(start, inUtc({ weekday: "narrow" }))} />
            {Array.from({ length: WEEKS }, (_, at) => (
              <Days key={at} days={weeks.at(at) ?? []} {...{ today, onOpen }} />
            ))}
          </View>
          <Legend days={shown} isHere={isHere} />
          {isHere && isLarge ? hint : null}
        </>
      ) : (
        <DayList days={shown.filter(({ day }) => day <= today).reverse()} onOpen={onOpen} />
      )}
    </View>
  );
}

const weekdayNames = (start: number, nameOf: (day: string) => string): string[] =>
  // 4 January 1970 was a Sunday.
  Array.from({ length: 7 }, (_, at) =>
    nameOf(`1970-01-${String(4 + start + at).padStart(2, "0")}`),
  );

/** One week, or the empty room of one. */
function Days({
  days,
  today,
  onOpen,
}: {
  days: readonly (Shown | null | "")[];
  today: string;
  onOpen: (day: string) => void;
}) {
  const { high } = useDaySize();
  const isPeriod = (one: Shown | null | "" | undefined) => !!one && one.looks.includes("period");
  if (days.length === 0) return <View style={{ minHeight: high }} />;
  return (
    <Week>
      {days.map((one, at) =>
        one ? (
          <MonthDay
            key={one.day}
            day={Number(one.day.slice(8))}
            label={[one.name, ...one.marks].join(", ")}
            looks={one.looks}
            place={placeOf(at > 0 && isPeriod(days[at - 1]), isPeriod(days[at + 1]))}
            hasDot={one.hasDot}
            isToday={one.day === today}
            isToCome={one.day > today}
            onPress={one.day > today ? undefined : () => onOpen(one.day)}
          />
        ) : (
          <View key={at} style={styles.nothing} />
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

/** At most as wide as the page, so that long words go on below. */
const Sign = ({ look, means }: { look: DayLook; means: CopyKey }) => (
  <View style={styles.sign}>
    <Meaning look={look} text={t("en", means)} />
  </View>
);

/** What the signs mean. Only those that are in this month. */
function Legend({ days, isHere }: { days: readonly Shown[]; isHere: boolean }) {
  const has = (look: Look) => days.some(({ looks }) => looks.includes(look));
  const hasDots = days.some(({ hasDot }) => hasDot);
  if (!isHere && !hasDots && days.every(({ looks }) => looks.length === 0)) return null;
  return (
    <View style={styles.legend}>
      {has("period") ? <Sign look={{ period: "alone" }} means="cycle.legend.period" /> : null}
      {isHere ? (
        // Its ring alone: there is one sun on a page, and that is on the day itself.
        <View style={styles.meaning}>
          <View style={styles.ringPlace}>
            <View style={styles.ring} />
          </View>
          <Text variant="bodySmall">{t("en", "phone.ui.today")}</Text>
        </View>
      ) : null}
      {hasDots ? <Sign look={{ hasNote: true }} means="cycle.legend.entry" /> : null}
      {has("estimatedPeriod") ? (
        <Sign look={{ estimated: true }} means="cycle.legend.estimatedPeriod" />
      ) : null}
      {has("fertile") ? <Sign look={{ fertile: true }} means="cycle.legend.fertile" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: space.s4 },
  // With 8 dp at each side, so that seven days are wide enough to press. `fitsWeek` counts it.
  grid: { marginHorizontal: -space.s2 },
  nothing: { flex: 1 },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s5, rowGap: space.s2 },
  sign: { maxWidth: "100%" },
  // Over the room that `MonthHead` always keeps.
  room: { marginTop: -ROOM, alignItems: "center", justifyContent: "center" },
  center: { alignSelf: "center" },
  hint: { textAlign: "center" },
  meaning: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  ringPlace: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.sunRing },
});
