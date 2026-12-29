import { t } from "@familia/copy";
import { shiftMonth, weeksOfMonth, type CycleDay, type CycleEstimate } from "@familia/domain";
import { ink, kind, space } from "@familia/tokens";
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";

import { useLocale, useMe } from "../../lib/signed-in";
import { Heading, Icon, ICONS, Button, Row, Rows, Text } from "../../ui";
import { looks as shared, MIN_TARGET } from "../../ui/looks";

import { fitsGrid, looksOf, marksOf, weekStartIn, type Look } from "./month-looks";
import { say } from "./parts/use-page";

const BACK = "M15 6l-6 6 6 6";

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

/**
 * A month in weeks. If the text of the phone is so large that seven days don't fit beside each
 * other, it is a list. Days to come can't be opened: nobody knows yet how they will be.
 */
export function Month({ month, onMonth, today, days, estimate, unsaved, onOpen }: Props) {
  const locale = useLocale();
  const { country } = useMe();
  const { width, fontScale } = useWindowDimensions();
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
    const hasDot = entry !== undefined && !looks.includes("period");
    const marks = marksOf(looks, {
      isToday: day === today,
      hasEntry: entry !== undefined,
      isUnsaved: unsaved.includes(day),
    });
    return { day, name: nameOf(day), marks: marks.map((mark) => t("en", mark)), looks, hasDot };
  }
  function goTo(next: string) {
    onMonth(next);
    say(titleOf(next));
  }

  const start = weekStartIn(country);
  const weeks = weeksOfMonth(month, start);
  return (
    <View style={styles.month}>
      <View style={styles.top}>
        <Heading>{titleOf(month)}</Heading>
        <View style={styles.ways}>
          {month === today.slice(0, 7) ? null : (
            <Button
              look="second"
              label={t("en", "cycle.month.today")}
              onPress={() => goTo(today.slice(0, 7))}
            />
          )}
          <Arrow
            lines={BACK}
            label={t("en", "cycle.month.before")}
            onPress={() => goTo(shiftMonth(month, -1))}
          />
          <Arrow
            lines={ICONS.goOn}
            label={t("en", "cycle.month.after")}
            onPress={() => goTo(shiftMonth(month, 1))}
          />
        </View>
      </View>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "phone.cycle.tapDay")}
      </Text>
      {fitsGrid(width, fontScale) ? (
        <>
          <View style={styles.grid}>
            <Weekdays start={start} nameOf={inUtc({ weekday: "narrow" })} />
            {weeks.map((week, at) => (
              <View key={at} style={styles.week}>
                {week.map((day, column) =>
                  day ? (
                    <Cell key={day} {...shownAs(day)} {...{ today, onOpen }} />
                  ) : (
                    <View key={column} style={styles.place} />
                  ),
                )}
              </View>
            ))}
          </View>
          <Legend looks={estimate && !estimate.isOver ? (estimate.fertile ? 3 : 2) : 1} />
        </>
      ) : (
        <DayList
          days={weeks
            .flat()
            .filter((day): day is string => day !== null && day <= today)
            .reverse()
            .map(shownAs)}
          onOpen={onOpen}
        />
      )}
    </View>
  );
}

function Arrow({ lines, label, onPress }: { lines: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: ink[200], borderless: true }}
      style={styles.arrow}
    >
      <Icon lines={lines} />
    </Pressable>
  );
}

/** Only to look at: the name of each day has its day of the week. */
function Weekdays({ start, nameOf }: { start: number; nameOf: (day: string) => string }) {
  return (
    <View
      style={styles.week}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {Array.from({ length: 7 }, (_, at) => (
        <View key={at} style={styles.place}>
          <Text variant="bodySmall" style={styles.weekday}>
            {/* 4 January 1970 was a Sunday. */}
            {nameOf(`1970-01-${String(4 + start + at).padStart(2, "0")}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Cell({
  day,
  name,
  marks,
  looks,
  hasDot,
  today,
  onOpen,
}: Shown & { today: string; onOpen: (day: string) => void }) {
  const label = [name, ...marks].join(", ");
  const isPeriod = looks.includes("period");
  const color = isPeriod ? shared.light : day > today ? styles.toCome : undefined;
  const inside = (
    <>
      <Text style={StyleSheet.flatten([styles.number, color, day === today && styles.today])}>
        {String(Number(day.slice(8)))}
      </Text>
      <View style={styles.dots}>{hasDot ? <View style={styles.dot} /> : null}</View>
    </>
  );
  if (day > today) {
    return (
      <View style={styles.place}>
        <View
          accessible
          accessibilityRole="text"
          accessibilityLabel={label}
          style={[styles.day, lookOf(looks)]}
        >
          {inside}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.place}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => onOpen(day)}
        style={({ pressed }) => [styles.day, lookOf(looks), pressed && styles.pressed]}
      >
        {inside}
      </Pressable>
    </View>
  );
}

/** The same in rows, in words. Without the days to come: the estimates are in words below. */
function DayList({ days, onOpen }: { days: Shown[]; onOpen: (day: string) => void }) {
  if (days.length === 0) return <Text>{t("en", "phone.cycle.noDays")}</Text>;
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

/** What the looks mean. Only those that the calendar can show now. */
function Legend({ looks }: { looks: number }) {
  const all = (["period", "estimatedPeriod", "fertile"] as const).slice(0, looks);
  return (
    <View style={styles.legend}>
      <Text variant="bodySmall" style={styles.legendTitle}>
        {t("en", "cycle.legend")}
      </Text>
      {all.map((look) => (
        <View key={look} style={styles.meaning}>
          <View style={[styles.sign, lookOf([look])]} />
          <Text variant="bodySmall" style={styles.words}>
            {t("en", `cycle.legend.${look}`)}
          </Text>
        </View>
      ))}
      <View style={styles.meaning}>
        <View style={styles.sign}>
          <View style={styles.dot} />
        </View>
        <Text variant="bodySmall" style={styles.words}>
          {t("en", "cycle.legend.entry")}
        </Text>
      </View>
    </View>
  );
}

function lookOf(looks: readonly Look[]): ViewStyle | undefined {
  if (looks.length > 1) return styles.both;
  // eslint-disable-next-line security/detect-object-injection -- one of three names
  return looks[0] && styles[looks[0]];
}

const styles = StyleSheet.create({
  month: { gap: space.s3 },
  top: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s2,
  },
  ways: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  arrow: {
    minWidth: MIN_TARGET,
    minHeight: MIN_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ink[400],
  },
  // To the edges of the phone, so that seven days are wide enough to press.
  grid: { marginHorizontal: -space.s4 },
  week: { flexDirection: "row" },
  place: { flex: 1, padding: 1 },
  weekday: { textAlign: "center", color: ink[600], fontWeight: "500" },
  day: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
  number: { color: ink[900], textAlign: "center" },
  toCome: { color: ink[700] },
  today: { fontWeight: "700", textDecorationLine: "underline" },
  dots: { height: 6, justifyContent: "center" },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: ink[900] },
  period: { backgroundColor: kind.conditions.deep },
  // Drawn differently, and not only in another color.
  estimatedPeriod: { borderWidth: 2, borderStyle: "dashed", borderColor: kind.conditions.deep },
  // The soft green alone can hardly be seen on white.
  fertile: {
    borderWidth: 1,
    borderColor: kind.visits.deep,
    backgroundColor: kind.visits.soft,
  },
  // Of the two borders, the dashed one.
  both: {
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: kind.conditions.deep,
    backgroundColor: kind.visits.soft,
  },
  legend: { gap: space.s2 },
  legendTitle: { fontWeight: "500" },
  meaning: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  sign: { width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  words: { flexShrink: 1 },
});
