// How a month and a week look. What the days mean, and which looks they have, the screens say.

import { space } from "@familia/tokens";
import { FONTS, LETTERS, Text } from "@familia/ui-mobile";
import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button, RoundButton } from "./Button";
import { Heading } from "./Heading";
import { ICONS } from "./Icon";
import { colors, MOST_WIDE, SMALL_TARGET, tagColors } from "./looks";
import { useGrown, useLargeText } from "./phone";

import type { ViewStyle } from "react-native";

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

/** What stands above and below the number of a day: its dot, and the room around both. */
const AROUND = 18;

/** What of a day is seen at each side of its sun, so that both can be told. */
const BESIDE_SUN = 4;
/** The ring of a sun. */
const RING = 2;
/** How wide the widest day is, such as 29, as a part of the size of its letters. A little is left over. */
const TWO_DIGITS = 1.2;

/**
 * How high each day is and how large its sun, which both grow with the text of the phone. `letters`:
 * the size of the number in the sun, in sp.
 */
function useDaySize(): { high: number; sun: number; letters: number } {
  const { width, fontScale } = useWindowDimensions();
  const wide = (Math.min(width, MOST_WIDE) - 2 * space.s2) / 7;
  const grown = useGrown();
  // With large text it is as wide as the day allows, but never up to the edge of a period.
  const sun = Math.min(30 * Math.max(1, fontScale), wide - 2 * BESIDE_SUN);
  // Where all letters grow evenly, a large number is wider than its sun. It would break in two.
  let letters: number = LETTERS.value.fontSize;
  while (letters > 8 && TWO_DIGITS * grown(letters) > sun - 2 * RING) letters -= 0.5;
  return { sun, letters, high: Math.max(HIGH + BETWEEN, grown(24) + AROUND, sun + AROUND) };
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
  /** Something of it is not saved. A hollow dot, in place of the one for what they wrote. */
  isUnsaved?: boolean;
  isToday?: boolean;
  /** Nobody knows yet how it will be, so its number is softer. Not with an estimate for it. */
  isToCome?: boolean;
};

/**
 * One day of a month, or the empty place of one. Pressing it opens the day, and changes nothing.
 * Without `onPress`, as for a day to come, it is only read. Each sign differs in its form and not
 * only in its color: a period is solid, an estimate has a dashed edge, a fertile day a thin solid
 * one, and today is a disc with a ring.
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
  const { high } = useDaySize();
  const cell = [styles.cell, { minHeight: high }];
  if (day === null) return <View style={cell} />;
  const inside = <Day {...{ day, look }} />;
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [...cell, pressed && styles.pressed]}
    >
      {inside}
    </Pressable>
  ) : (
    <View accessible accessibilityRole="text" accessibilityLabel={label} style={cell}>
      {inside}
    </View>
  );
}

function Day({ day, look }: { day: number; look: DayLook }) {
  const { period, isToday = false, isToCome = false, estimated, fertile } = look;
  const { sun, letters } = useDaySize();
  const number = (
    <Text
      variant="value"
      style={StyleSheet.flatten([
        styles.number,
        isToCome && !estimated && !fertile && styles.toCome,
        period && !isToday && styles.onPeriod,
        isToday && { ...styles.today, fontSize: letters },
      ])}
    >
      {day}
    </Text>
  );
  return (
    <Signs look={look} style={styles.day}>
      {isToday ? (
        <Sun size={sun} onDark={period !== undefined}>
          {number}
        </Sun>
      ) : (
        number
      )}
      {/* Always there, so that the numbers of a week stand on one line. */}
      {/* A new one each time: Android forgets the round corners if the ground only comes later. */}
      <Dot key={`${look.hasNote} ${look.isUnsaved}`} look={look} />
    </Signs>
  );
}

/** Full for something that they wrote, hollow for something that is not saved, or only its place. */
const Dot = ({ look: { period, hasNote, isUnsaved } }: { look: DayLook }) => (
  <View
    style={[
      styles.dot,
      isUnsaved
        ? [styles.hollow, period && styles.hollowOnPeriod]
        : hasNote && (period ? styles.dotOnPeriod : styles.dotOn),
    ]}
  />
);

/** The ground and the edges of a day. */
function Signs({
  look: { period, estimated = false, fertile = false },
  style,
  children,
}: {
  look: DayLook;
  style: ViewStyle;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        style,
        // eslint-disable-next-line security/detect-object-injection -- one of four names
        period && [styles.period, styles[period]],
        !period && fertile && !estimated && styles.fertile,
        !period && estimated && styles.estimated,
      ]}
    >
      {/* Both at once: the solid edge inside of the dashed one, so that both can be told. */}
      {!period && fertile && estimated ? <View style={[styles.fertile, styles.within]} /> : null}
      {children}
    </View>
  );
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

/**
 * Room for six weeks, so that nothing below it moves from month to month. What the signs mean is
 * `below`, close to the last week: the room that is left over comes after it, and not between them.
 */
export function Weeks({ below, children }: { below?: ReactNode; children: ReactNode }) {
  const { high } = useDaySize();
  const weeks = Children.count(children);
  return (
    <View style={{ minHeight: 6 * high }}>
      {children}
      <View style={styles.belowWeeks}>{below}</View>
      <View style={{ height: Math.max(0, 6 - weeks) * high }} />
    </View>
  );
}

/**
 * The month between its arrows, which never move. Below it is room that is always there: for the way
 * back to today, or for the note while they are there.
 */
export function MonthHead({
  title,
  before,
  after,
  today,
  note,
}: {
  title: string;
  before: { label: string; onPress: () => void };
  after: { label: string; onPress: () => void };
  /**
   * Null while they look at the month of today. With large text it is not here, but in a `ToToday`
   * below the days: that would be a hole in one month, and move all days in the others.
   */
  today: { label: string; onPress: () => void } | null;
  /** One or two short lines for the month of today. Not with large text: put it below the days. */
  note?: string | undefined;
}) {
  const { fontScale } = useWindowDimensions();
  const isLarge = useLargeText();
  // As high as the higher of the two: the button with its line, or two lines of the note.
  const room = Math.max(HIGH, 24 * fontScale + 17, 2 * 21 * fontScale);
  return (
    <View>
      <View style={styles.monthHead}>
        <RoundButton icon={ICONS.goBack} {...before} />
        <View style={styles.monthPlace}>
          <Heading style={styles.monthName}>
            {/* Large text would break some of the names and not others, and the arrows would move. */}
            {isLarge ? title.replace(/ (?=\S+$)/, "\n") : title}
          </Heading>
        </View>
        <RoundButton icon={ICONS.goOn} {...after} />
      </View>
      {isLarge ? null : (
        <View style={[styles.toToday, { minHeight: room }]}>
          {today ? (
            <Button look="quiet" {...today} style={styles.center} />
          ) : note ? (
            <Text variant="bodySmall" emphasis="secondary" style={styles.note}>
              {note}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

/** The way back to the month of today, with large text. Put it below the days. */
export function ToToday({ today }: { today: { label: string; onPress: () => void } | null }) {
  const isLarge = useLargeText();
  return isLarge && today ? <Button look="quiet" {...today} style={styles.center} /> : null;
}

/**
 * What one look means, for below the month. Only those that it shows. Today is its ring alone: there
 * is one sun on a page, and that is on the day itself.
 */
export function Meaning({ look, text }: { look: DayLook; text: string }) {
  return (
    <View style={styles.meaning}>
      <Signs look={look} style={styles.sign}>
        {look.isToday ? <View style={styles.ring} /> : null}
        {look.hasNote || look.isUnsaved ? <Dot look={look} /> : null}
      </Signs>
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
    borderWidth: RING,
    borderColor: colors.sunRing,
  },
  sunOnDark: { borderColor: colors.page },
  week: { flexDirection: "row" },
  // The page is `narrow` for the days, but not for words.
  belowWeeks: { marginTop: space.s3, marginHorizontal: space.s2 },
  weekday: { flex: 1, alignItems: "center", paddingBottom: space.s1 },
  // It has the room between the weeks inside, so that a press between two days is one of them.
  cell: { flex: 1, paddingVertical: BETWEEN / 2 },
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
  toCome: { color: colors.textSoft },
  onPeriod: { color: colors.onAct },
  today: { fontFamily: FONTS.semibold },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  dotOn: { backgroundColor: colors.text },
  dotOnPeriod: { backgroundColor: colors.page },
  // A little larger, so that it has a hole that can be seen. It takes the same room.
  hollow: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 0,
    marginBottom: -1,
    borderWidth: 1.5,
    borderColor: colors.text,
  },
  hollowOnPeriod: { borderColor: colors.page },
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
  },
  within: { position: "absolute", top: 2, bottom: 2, left: 2, right: 2, borderRadius: ROUND - 3 },
  estimated: {
    borderRadius: ROUND,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: PERIOD,
  },
  monthHead: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  monthPlace: { flex: 1 },
  monthName: { textAlign: "center" },
  // The words are lower than the room. So the empty part of it lies under the name of the month and
  // the names of the days, which can't be pressed.
  toToday: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: -space.s2,
    marginBottom: -space.s1,
  },
  note: { textAlign: "center" },
  center: { alignSelf: "center" },
  // At most as wide as the page, so that long words go on below.
  meaning: { flexDirection: "row", alignItems: "center", gap: space.s2, maxWidth: "100%" },
  sign: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  ring: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.sunRing },
  meaningWords: { flexShrink: 1 },
});
