import { t } from "@familia/copy";
import { labScaleOf } from "@familia/domain";
import { ink, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { useDates } from "../../lib/me/dates";

const HEIGHT = 200;
/** Room for half a dot at each side. */
const EDGE = 6;
/** With more, the dots would hide the line. */
const MOST_DOTS = 60;
const timeOf = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

/** Where each point is, in a drawing that is so wide. The oldest is at the left. */
export function placesOf(
  points: { id: string; day: string; number: number }[],
  { low, high, width }: { low: number; high: number; width: number },
) {
  const [start, end] = [points[0]?.day ?? "", points.at(-1)?.day ?? ""];
  const length = timeOf(end) - timeOf(start);
  const room = Math.max(0, width - 2 * EDGE);
  return points.map(({ id, day, number }) => ({
    id,
    // In the middle if all are of one day.
    x: EDGE + (length === 0 ? 0.5 : (timeOf(day) - timeOf(start)) / length) * room,
    // From the top, because that is how a drawing counts.
    y: EDGE + (1 - (number - low) / (high - low)) * (HEIGHT - 2 * EDGE),
  }));
}

/**
 * One test over time. Nothing in it says which values are good: there is one color, and the
 * lab's range is only in the table, as the report has it.
 */
export function TrendChart({ points }: { points: { id: string; day: string; number: number }[] }) {
  const { locale, date } = useDates();
  // Until the phone says how wide it is.
  const [width, setWidth] = useState(240);
  const { ticks, digits } = labScaleOf(points.map(({ number }) => number));
  const [low, high] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const places = placesOf(points, { low, high, width });
  const [from, to] = [date(points[0]?.day ?? ""), date(points.at(-1)?.day ?? "")];
  const shown = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  const format = new Intl.NumberFormat(locale, digits <= 20 ? shown : {});
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("en", "trend.said", { count: points.length, from, to })}
      style={styles.all}
    >
      {/* The numbers are beside the drawing and not in it, so they grow with the text size. */}
      <View style={styles.row}>
        <View style={styles.ticks}>
          {[...ticks].reverse().map((tick) => (
            <Text key={tick} variant="label">
              {format.format(tick)}
            </Text>
          ))}
        </View>
        <View
          style={styles.drawing}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        >
          <Svg width={width} height={HEIGHT}>
            {ticks.map((tick) => {
              const y = EDGE + (1 - (tick - low) / (high - low)) * (HEIGHT - 2 * EDGE);
              return <Path key={tick} d={`M0 ${y}H${width}`} stroke={ink[200]} strokeWidth={1} />;
            })}
            <Path
              d={places.map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x} ${y}`).join("")}
              stroke={ink[900]}
              strokeWidth={2}
              fill="none"
              strokeLinejoin="round"
            />
            {places.length > MOST_DOTS
              ? null
              : places.map(({ id, x, y }) => (
                  <Circle key={id} cx={x} cy={y} r={4} fill={ink[900]} />
                ))}
          </Svg>
        </View>
      </View>
      <Text variant="label">{from === to ? from : t("en", "phone.chart.dates", { from, to })}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space.s2 },
  row: { flexDirection: "row", gap: space.s2 },
  ticks: { justifyContent: "space-between", alignItems: "flex-end", minHeight: HEIGHT },
  drawing: { flex: 1, minHeight: HEIGHT },
});
