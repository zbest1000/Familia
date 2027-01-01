import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { useDayInWords } from "../lib/dates";

import { colors } from "./looks";
import { useGrown, useLargeText } from "./phone";

/** One moment: its calendar day, or the time of it, and one number for each line. */
export type ChartPoint = { at: string; values: readonly number[] };

/** With more, the points would hide the line. */
const MOST_POINTS = 60;
/** Room for half of the largest point. */
const EDGE = 7;

/** The steps between the lines across, times 1, 10, 100, 0.1 and so on. The first that fits. */
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];
/** One more digit than the others, so only for numbers from 1 on. */
const LONGER = [1.5, 7.5];
/** These steps can also begin at half of one, which is as round: 145, 155 and 165. */
const EVEN_HALVES = [1, 2];
/** Without what a computer adds to 0.1 + 0.2. */
const clean = (number: number) => Number(number.toPrecision(12));

/** Three quiet lines across, with even numbers, so that all values are between them. */
export function threeTicks(values: readonly number[], leastSpan = 0): [number, number, number] {
  const [least, most] = [Math.min(...values), Math.max(...values)];
  // If all of them are 0, there is nothing to go by: 0, 1 and 2, which suit whole numbers too.
  const span = Math.max(most - least, leastSpan, Math.abs(most) / 100) || 2;
  const middle = (least + most) / 2;
  for (let power = Math.floor(Math.log10(span / 2)); ; power++) {
    const steps = STEPS.filter((one) => power >= 0 || !LONGER.includes(one));
    for (const step of steps.map((one) => one * 10 ** power)) {
      if (2 * step < span - step * 1e-9) continue;
      // The first line is one of these times the part: all of the values must be between the lines,
      // and they stand as near to the middle of the drawing as they can.
      const isEven = EVEN_HALVES.includes(clean(step / 10 ** power)) && step >= 2;
      const part = isEven ? step / 2 : step;
      const lines = clean(step / part);
      const lowest = Math.ceil(clean(most / part)) - 2 * lines;
      const highest = Math.floor(clean(least / part));
      const wanted = Math.round(clean(middle / part)) - lines;
      const nearest = Math.max(lowest, Math.min(highest, wanted));
      // No number is below nothing if no value is.
      const first = least >= 0 ? Math.max(0, nearest) : nearest;
      if (first > highest) continue;
      return [0, 1, 2].map((line) => clean((first + line * lines) * part)) as [
        number,
        number,
        number,
      ];
    }
  }
}

const timeOf = (at: string) => Date.parse(at.length === 10 ? `${at}T00:00:00.000Z` : at);

/** Where each moment is from the left, from 0 to 1. In the middle if there is only one time. */
function acrossOf(points: readonly ChartPoint[]): number[] {
  const times = points.map(({ at }) => timeOf(at));
  const [first, last] = [Math.min(...times), Math.max(...times)];
  return times.map((time) => (last === first ? 0.5 : (time - first) / (last - first)));
}

/**
 * Numbers over time: one line, or two for blood pressure. It has one color, and says nothing about
 * which values are good. `points` has the oldest first. With fewer than two there is no chart: the
 * number above it is enough. Offer the same as a table beside it, always.
 */
export function LineChart({
  points,
  names,
  format = String,
  say = format,
  dayInWords,
  leastSpan = 0,
}: {
  points: readonly ChartPoint[];
  /** What each line is, if there are two. */
  names?: readonly [string, string] | undefined;
  /** A number as it is written beside the lines. */
  format?: (value: number) => string;
  /** The same for a screen reader, with its unit: it can't see that anywhere near. */
  say?: (value: number) => string;
  /** How a day is written. "Today" or "4 March" without it. Records always say the whole date. */
  dayInWords?: (day: string) => string;
  /** How far apart the outer numbers are at least, so that small changes look small. */
  leastSpan?: number;
}) {
  const nearness = useDayInWords();
  const { width: ofPhone } = useWindowDimensions();
  const isLarge = useLargeText();
  const grown = useGrown();
  // Known once it is on the screen. Until then about as wide as it will be.
  const [width, setWidth] = useState(Math.max(0, ofPhone - 2 * space.s4 - 40));
  if (points.length < 2) return null;

  const dayOf = dayInWords ?? ((at: string) => nearness(at.length === 10 ? at : new Date(at)));
  const high = isLarge ? 240 : 200;
  // Half of a number stands above the upper line, and half of one below the lower.
  const edge = Math.max(EDGE, grown(LETTERS.label.lineHeight) / 2);
  const ticks = threeTicks(
    points.flatMap(({ values }) => values),
    leastSpan,
  );
  const down = (value: number) =>
    edge + (1 - (value - ticks[0]) / (ticks[2] - ticks[0])) * (high - 2 * edge);
  const across = acrossOf(points).map((part) => EDGE + part * Math.max(0, width - 2 * EDGE));
  const lines = (names ?? [""]).map((name, line) => ({
    name,
    isSecond: line === 1,
    dots: points.map(({ values }, i) => ({
      x: across.at(i) ?? 0,
      y: down(values.at(line) ?? 0),
    })),
  }));
  const [from, to] = [points[0], points.at(-1)].map((point) => dayOf(point?.at ?? ""));

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={lines
        .map(({ name }, line) => [name, said(points, line, say, dayOf)].filter(Boolean).join(". "))
        .join(" ")}
      style={styles.all}
    >
      {names ? <Names names={names} /> : null}
      <View style={styles.row}>
        {/* The numbers are beside the drawing and not in it, so they grow with the text size. */}
        <View style={[styles.ticks, { height: high }]}>
          {[...ticks].reverse().map((tick) => (
            <Text key={tick} variant="label" emphasis="tertiary">
              {format(tick)}
            </Text>
          ))}
        </View>
        <View
          style={[styles.drawing, { height: high }]}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        >
          <Svg width={width} height={high}>
            {ticks.map((tick) => (
              <Path
                key={tick}
                d={`M0 ${down(tick)}H${width}`}
                stroke={colors.hairline}
                strokeWidth={1}
              />
            ))}
            {/* Down to the day of the newest one. */}
            <Path
              d={`M${across.at(-1) ?? 0} ${lines[0]?.dots.at(-1)?.y ?? 0}V${high}`}
              stroke={colors.edge}
              strokeWidth={1}
            />
            {lines.map(({ name, dots, isSecond }) => (
              <Line key={name} {...{ dots, isSecond }} />
            ))}
          </Svg>
        </View>
      </View>
      <View style={styles.ends}>
        <Text variant="label" emphasis="tertiary">
          {from}
        </Text>
        {from === to ? null : (
          // At the right also if it needs a line of its own: there the line of the chart ends.
          <Text variant="label" emphasis="tertiary" style={styles.end}>
            {to}
          </Text>
        )}
      </View>
    </View>
  );
}

/** The newest, the lowest and the highest, with their days. */
function said(
  points: readonly ChartPoint[],
  line: number,
  say: (value: number) => string,
  dayOf: (at: string) => string,
): string {
  const all = points.map(({ at, values }) => ({ at, value: values.at(line) ?? 0 }));
  const first = all[0] ?? { at: "", value: 0 };
  const newest = all.at(-1) ?? first;
  // The newest of those that are the same.
  const lowest = all.reduce((a, b) => (b.value <= a.value ? b : a), first);
  const highest = all.reduce((a, b) => (b.value >= a.value ? b : a), first);
  return t("en", "phone.ui.chart.said", {
    newest: say(newest.value),
    newestDay: dayOf(newest.at),
    lowest: say(lowest.value),
    lowestDay: dayOf(lowest.at),
    highest: say(highest.value),
    highestDay: dayOf(highest.at),
  });
}

/** The second one is dashed, with hollow points: they differ in more than the place. */
function Line({ dots, isSecond }: { dots: { x: number; y: number }[]; isSecond: boolean }) {
  const newest = dots.length - 1;
  return (
    <>
      <Path
        d={dots
          .map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
          .join("")}
        fill="none"
        stroke={colors.text}
        strokeWidth={2}
        strokeLinejoin="round"
        {...(isSecond && { strokeDasharray: "6 4" })}
      />
      {dots.map(({ x, y }, i) =>
        i < newest && dots.length > MOST_POINTS ? null : (
          <Circle
            key={i}
            cx={x}
            cy={y}
            // 9 dp for the newest and 5 for the others, with their edge.
            r={(i === newest ? 4.5 : 2.5) - (isSecond ? 0.75 : 0)}
            fill={isSecond ? colors.page : colors.text}
            {...(isSecond && { stroke: colors.text, strokeWidth: 1.5 })}
          />
        ),
      )}
    </>
  );
}

function Names({ names }: { names: readonly [string, string] }) {
  return (
    <View style={styles.names}>
      {names.map((name, line) => (
        <View key={name} style={styles.name}>
          <Svg width={32} height={12}>
            <Line
              dots={[
                { x: 2, y: 6 },
                { x: 26, y: 6 },
              ]}
              isSecond={line === 1}
            />
          </Svg>
          <Text variant="bodySmall">{name}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space.s2 },
  row: { flexDirection: "row", gap: space.s2 },
  ticks: { justifyContent: "space-between", alignItems: "flex-end" },
  drawing: { flex: 1 },
  ends: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space.s4,
  },
  end: { marginLeft: "auto", textAlign: "right" },
  names: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s6, rowGap: space.s1 },
  name: { flexDirection: "row", alignItems: "center", gap: space.s2 },
});
