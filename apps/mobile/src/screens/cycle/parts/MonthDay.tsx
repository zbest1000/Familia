import { FONTS, Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { colors, Sun } from "../../../ui";
import { MOST_WIDE, tagColors } from "../../../ui/looks";

import type { Look, Place } from "../month-looks";

/** The red of a period that they entered, and of the edge of an estimated one. */
const PERIOD = tagColors.severe.text;
const FERTILE = tagColors.done;

const SUN = 30;
/** What stands above and below the number: its dot, and the room around both. */
const AROUND = 18;

/** How high each day is and how large the sun, which both grow with the text of the phone. */
export function useDaySize(): { high: number; sun: number } {
  const { width, fontScale } = useWindowDimensions();
  // The page has 8 dp at each side of the calendar.
  const wide = (Math.min(width, MOST_WIDE) - 16) / 7;
  const sun = Math.min(SUN * Math.max(1, fontScale), wide - 2);
  return { sun, high: Math.max(52, 24 * fontScale + AROUND, sun + AROUND) };
}

type Props = {
  day: number;
  /** The whole date and all that it shows, in words. */
  label: string;
  looks: readonly Look[];
  /** In the band of a period. */
  place: Place;
  hasDot: boolean;
  isToday: boolean;
  /** Nobody knows yet how it will be, so its number is softer. */
  isToCome: boolean;
  /** Without one, as for a day to come, it is only read. */
  onPress?: (() => void) | undefined;
};

/**
 * One day of a month. Each sign differs in its form and not only in its color: a period is solid,
 * an estimate has a dashed edge, a fertile day a thin solid one, and today is a disc with a ring.
 */
export function MonthDay({ label, onPress, ...day }: Props) {
  const { high } = useDaySize();
  const cell = [styles.cell, { minHeight: high }];
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [...cell, pressed && styles.pressed]}
    >
      <Drawn {...day} />
    </Pressable>
  ) : (
    <View accessible accessibilityRole="text" accessibilityLabel={label} style={cell}>
      <Drawn {...day} />
    </View>
  );
}

function Drawn({
  day,
  looks,
  place,
  hasDot,
  isToday,
  isToCome,
}: Pick<Props, "day" | "looks" | "place" | "hasDot" | "isToday" | "isToCome">) {
  const { sun } = useDaySize();
  const isPeriod = looks.includes("period");
  const isFertile = looks.includes("fertile");
  const isEstimated = looks.includes("estimatedPeriod");
  const number = (
    <Text
      variant="value"
      style={StyleSheet.flatten([
        styles.number,
        isToCome && styles.toCome,
        isPeriod && !isToday && styles.onPeriod,
        isToday && styles.today,
      ])}
    >
      {day}
    </Text>
  );
  return (
    <View
      style={[
        styles.day,
        // eslint-disable-next-line security/detect-object-injection -- one of four names
        isPeriod && [styles.period, styles[place]],
        isFertile && !isEstimated && styles.fertile,
        isEstimated && styles.estimated,
      ]}
    >
      {/* Both at once: the solid edge inside of the dashed one, so that both can be told. */}
      {isFertile && isEstimated ? <View style={[styles.fertile, styles.within]} /> : null}
      {isToday ? (
        <Sun size={sun} onDark={isPeriod}>
          {number}
        </Sun>
      ) : (
        number
      )}
      {/* Always there, so that the numbers of a week stand on one line. */}
      <View style={[styles.dot, hasDot && (isPeriod ? styles.dotOnPeriod : styles.dotOn)]} />
    </View>
  );
}

const ROUND = 12;

const styles = StyleSheet.create({
  // It has the room between the weeks inside, so that a press between two days is one of them.
  cell: { flex: 1, paddingVertical: 2 },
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
});
