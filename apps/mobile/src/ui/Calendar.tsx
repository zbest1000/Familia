// How a month and a week look. What the days mean, and which looks they have, the screens say.

import { space } from "@familia/tokens";
import { FONTS, Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";

import { Button, RoundButton } from "./Button";
import { Heading } from "./Heading";
import { ICONS } from "./Icon";
import { colors, SMALL_TARGET, tagColors } from "./looks";

import type { ReactNode } from "react";

/** The red of a period that they entered, and of the edge of an estimated one. */
const PERIOD = tagColors.severe.text;
const FERTILE = tagColors.done;

/** A sun: now, today or this week. For nothing else, and with a word that says so. */
export function Sun({
  size = 30,
  onDark = false,
  children,
}: {
  size?: number;
  /** On a period day the ring is white. */
  onDark?: boolean;
  children?: ReactNode;
}) {
  return (
    <View
      style={[
        styles.sun,
        { width: size, height: size, borderRadius: size / 2 },
        onDark && styles.sunOnDark,
      ]}
    >
      {children}
    </View>
  );
}

/** Whether seven days fit beside each other, each wide enough to press and for its number. */
export const fitsWeek = (width: number, fontScale: number): boolean =>
  // The page is `narrow`: 8 dp at each side.
  (width - 2 * space.s2) / 7 >= Math.max(SMALL_TARGET, 20 * fontScale + 4);

export type DayLook = {
  /** A day that they entered. Days beside each other join to one band. */
  period?: "alone" | "first" | "middle" | "last" | undefined;
  /** Only an estimate. */
  estimated?: boolean;
  fertile?: boolean;
  /** They wrote something, and not only that. */
  hasNote?: boolean;
  isToday?: boolean;
};

/**
 * One day of a month, or the empty place of one. Pressing it opens the day, and changes nothing.
 * Without `onPress`, as for a day to come, it is only read.
 */
export function DayCell({
  day,
  label,
  look = {},
  onPress,
}: {
  /** Null for a place before the first day or after the last one. */
  day: number | null;
  /** The whole date and all that it shows, in words. */
  label?: string;
  look?: DayLook;
  onPress?: (() => void) | undefined;
}) {
  if (day === null) return <View style={styles.cell} />;
  const inside = <Day {...{ day, look }} />;
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
    >
      {inside}
    </Pressable>
  ) : (
    <View accessible accessibilityRole="text" accessibilityLabel={label} style={styles.cell}>
      {inside}
    </View>
  );
}

function Day({ day, look }: { day: number; look: DayLook }) {
  const { period, isToday = false, hasNote = false } = look;
  const number = (
    <Text
      variant="value"
      style={StyleSheet.flatten([
        styles.number,
        period && !isToday && styles.onPeriod,
        isToday && styles.today,
      ])}
    >
      {day}
    </Text>
  );
  return (
    <View style={[styles.day, ...groundOf(look)]}>
      {isToday ? <Sun onDark={period !== undefined}>{number}</Sun> : number}
      {/* Always there, so that the numbers of a week stand on one line. */}
      <View style={[styles.dot, hasNote && (period ? styles.dotOnPeriod : styles.dotOn)]} />
    </View>
  );
}

function groundOf({ period, estimated = false, fertile = false }: DayLook) {
  if (period) {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    return [styles.period, styles[period]];
  }
  return [fertile && styles.fertile, estimated && styles.estimated];
}

/** The seven places of a week. */
export function Week({ children }: { children: ReactNode }) {
  return <View style={styles.week}>{children}</View>;
}

/** The names of the days above the weeks. Only to look at: each day says its own. */
export function Weekdays({ names }: { names: readonly string[] }) {
  return (
    <View
      style={styles.week}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {names.map((name, at) => (
        <View key={at} style={styles.weekday}>
          <Text variant="label" emphasis="secondary">
            {name}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Room for six weeks, so that nothing below it moves from month to month. */
export function Weeks({ children }: { children: ReactNode }) {
  return <View style={styles.weeks}>{children}</View>;
}

/** The month between its arrows, and the way back to today on a line that is always there. */
export function MonthHead({
  title,
  before,
  after,
  today,
}: {
  title: string;
  before: { label: string; onPress: () => void };
  after: { label: string; onPress: () => void };
  /** Null while they look at the month of today. */
  today: { label: string; onPress: () => void } | null;
}) {
  return (
    <View>
      <View style={styles.monthHead}>
        <RoundButton icon={ICONS.goBack} {...before} />
        <View style={styles.monthPlace}>
          <Heading style={styles.monthName}>{title}</Heading>
        </View>
        <RoundButton icon={ICONS.goOn} {...after} />
      </View>
      <View style={styles.toToday}>
        {today ? <Button look="quiet" {...today} style={styles.center} /> : null}
      </View>
    </View>
  );
}

/** What one look means, for below the month. Only those that it shows. */
export function Meaning({ look, text }: { look: DayLook; text: string }) {
  return (
    <View style={styles.meaning}>
      <View style={[styles.sign, ...groundOf(look)]}>
        {look.isToday ? <Sun size={22} /> : null}
        {look.hasNote ? <View style={[styles.dot, styles.dotOn]} /> : null}
      </View>
      <Text variant="bodySmall" style={styles.meaningWords}>
        {text}
      </Text>
    </View>
  );
}

const ROUND = 12;
const HIGH = 48;
const BETWEEN = 4;

const styles = StyleSheet.create({
  sun: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.sun,
    borderWidth: 2,
    borderColor: colors.sunRing,
  },
  sunOnDark: { borderColor: colors.page },
  week: { flexDirection: "row" },
  weeks: { minHeight: 6 * (HIGH + BETWEEN) },
  weekday: { flex: 1, alignItems: "center", paddingBottom: space.s1 },
  // It has the room between the weeks inside, so that a press between two days is one of them.
  cell: { flex: 1, minHeight: HIGH + BETWEEN, paddingVertical: BETWEEN / 2 },
  pressed: { opacity: 0.6 },
  day: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 1,
    paddingTop: 6,
    paddingBottom: 2,
  },
  number: { textAlign: "center" },
  onPeriod: { color: colors.onAct },
  today: { fontFamily: FONTS.semibold, lineHeight: 26 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  dotOn: { backgroundColor: colors.text },
  dotOnPeriod: { backgroundColor: colors.page },
  period: { backgroundColor: PERIOD },
  alone: { borderRadius: ROUND },
  // Without the room beside it, so that the band has no gaps.
  first: { borderTopLeftRadius: ROUND, borderBottomLeftRadius: ROUND, marginRight: 0 },
  middle: { marginHorizontal: 0 },
  last: { borderTopRightRadius: ROUND, borderBottomRightRadius: ROUND, marginLeft: 0 },
  fertile: {
    borderRadius: ROUND,
    borderWidth: 1,
    borderColor: FERTILE.text,
    backgroundColor: FERTILE.ground,
  } satisfies ViewStyle,
  // Over the edge of the other one, because it is wider and dashed.
  estimated: {
    borderRadius: ROUND,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: PERIOD,
  },
  monthHead: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  monthPlace: { flex: 1 },
  monthName: { textAlign: "center" },
  toToday: { minHeight: HIGH, alignItems: "center" },
  center: { alignSelf: "center" },
  meaning: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  sign: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  meaningWords: { flexShrink: 1 },
});
