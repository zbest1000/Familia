import { t } from "@familia/copy";
import {
  bmiOfReading,
  heightIn,
  leastSpan,
  type Measurement,
  type MeasurementKind,
  numbersOf,
  placesOf,
  ticksFor,
  type TypedHeight,
} from "@familia/domain";
import { ink, space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { useLocale } from "../../lib/signed-in";
import { Button, Card, Heading, Text } from "../../ui";
import { dayInWords } from "../daily/words";

import { plain } from "./words";

import type { Unit } from "./form";

/** With more, the dots would hide the line. */
const MOST_DOTS = 60;
/** Without the edges. */
const HIGH = 208;
/** Half as high as a number beside the chart, and room for a dot at the very top or bottom. */
const EDGE = 8;
/** As many rows as the table has at first, and with each press on its button. */
export const PART = 30;

/** One line for each number. They differ in more than the color. */
const LINES = [
  { color: ink[900], dash: undefined, isHollow: false },
  { color: ink[500], dash: "6 4", isHollow: true },
] as const;

type Shared = { kind: MeasurementKind; entries: Measurement[]; unit: Unit };

/**
 * All measurements of one kind over time, as a drawing or as a table with the same numbers.
 * `entries` has the newest first. Nothing in it says which values are good.
 */
export function Chart({
  kind,
  entries,
  height,
}: Omit<Shared, "unit"> & { height: TypedHeight | null }) {
  const [asTable, setAsTable] = useState(false);
  const [newest] = entries;
  // All in the one that they used last, so that the newest number is as they know it.
  const unit = newest?.reading.kind === "weight" ? newest.reading.typed.unit : "kg";
  if (entries.length < 2) {
    return (
      <Card style={styles.card}>
        <Heading>{t("en", "measurements.chart")}</Heading>
        <Text emphasis="secondary">{t("en", "measurements.chart.tooFew")}</Text>
      </Card>
    );
  }
  return (
    <Card style={styles.card}>
      <Heading>{t("en", "measurements.chart")}</Heading>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", `measurements.chart.unit.${kind}`, { unit })}
      </Text>
      {asTable ? (
        <Table {...{ kind, entries, unit, height }} />
      ) : (
        <Drawing {...{ kind, entries, unit }} />
      )}
      <Button
        look="second"
        label={t("en", asTable ? "measurements.chart.showChart" : "measurements.chart.showTable")}
        onPress={() => setAsTable(!asTable)}
      />
    </Card>
  );
}

function Drawing({ kind, entries, unit }: Shared) {
  const locale = useLocale();
  /** Known once it is on the screen. */
  const [width, setWidth] = useState(0);
  // The numbers grow with the text size of the phone. Then the drawing does too, so that each still
  // stands beside its own line, and there is room for all.
  const { fontScale } = useWindowDimensions();
  const edge = EDGE * Math.max(1, fontScale);
  const inOrder = [...entries].reverse();
  const numbers = inOrder.map(({ reading }) => numbersOf(reading, unit));
  const ticks = ticksFor(numbers.flat(), leastSpan(kind, unit));
  const places = placesOf(inOrder.map(({ measuredOn }) => measuredOn));
  const across = (place: number) => (place / 100) * width;
  const inner = Math.max(HIGH, (ticks.length - 1) * 2 * edge);
  const high = inner + 2 * edge;
  const down = (value: number) => edge + (heightIn(ticks, value) / 100) * inner;
  const lines = LINES.slice(0, numbers[0]?.length ?? 1).map((look, line) => ({
    ...look,
    points: numbers.map((values, i) => ({
      x: across(places.at(i) ?? 0),
      y: down(values.at(line) ?? 0),
    })),
  }));
  const [from = "", to = ""] = [inOrder[0], inOrder.at(-1)].map((one) =>
    one ? dayInWords(locale, one.measuredOn) : "",
  );
  const said = { unit, from, to, count: entries.length };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t("en", `measurements.chart.said.${kind}`, said)}
      style={styles.card}
    >
      {kind === "blood_pressure" ? <Legend /> : null}
      <View style={styles.drawing}>
        {/* The numbers are beside the drawing and not in it, so they grow with the text size. */}
        <View style={[styles.ticks, { height: high }]}>
          {ticks.map((tick) => (
            // As high as the room above and below the lines. The number is in the middle of it, also
            // where a phone makes large text grow less than it says.
            <View key={tick} style={[styles.tick, { height: 2 * edge }]}>
              <Text variant="legal" emphasis="secondary" style={styles.number}>
                {String(tick)}
              </Text>
            </View>
          ))}
        </View>
        <View
          style={[styles.lines, { height: high }]}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        >
          {width > 0 ? (
            <Svg width={width} height={high}>
              {ticks.map((tick) => (
                <Path
                  key={tick}
                  d={`M0 ${down(tick)}H${width}`}
                  stroke={ink[200]}
                  strokeWidth={1}
                />
              ))}
              {lines.map((line) => (
                <Line key={line.color} {...line} />
              ))}
            </Svg>
          ) : null}
        </View>
      </View>
      <View style={styles.ends}>
        <Text variant="legal" emphasis="secondary">
          {from}
        </Text>
        {from === to ? null : (
          <Text variant="legal" emphasis="secondary">
            {to}
          </Text>
        )}
      </View>
    </View>
  );
}

function Line({
  points,
  color,
  dash,
  isHollow,
}: {
  points: { x: number; y: number }[];
  color: string;
  dash: string | undefined;
  isHollow: boolean;
}) {
  return (
    <>
      <Path
        d={points
          .map(({ x, y }, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
          .join("")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        {...(dash && { strokeDasharray: dash })}
      />
      {(points.length > MOST_DOTS ? [] : points).map(({ x, y }, i) => (
        <Circle
          key={i}
          cx={x}
          cy={y}
          r={4}
          fill={isHollow ? "#FFFFFF" : color}
          stroke={isHollow ? color : "#FFFFFF"}
          strokeWidth={2}
        />
      ))}
    </>
  );
}

function Legend() {
  const names = ["measurements.legend.systolic", "measurements.legend.diastolic"] as const;
  return (
    <View style={styles.legend}>
      {LINES.map(({ color, dash, isHollow }, i) => (
        <View key={color} style={styles.name}>
          <Svg width={32} height={12}>
            <Line
              points={[
                { x: 1, y: 6 },
                { x: 31, y: 6 },
              ]}
              {...{ color, dash, isHollow }}
            />
          </Svg>
          <Text variant="bodySmall">{t("en", names.at(i) ?? names[0])}</Text>
        </View>
      ))}
    </View>
  );
}

function Table({ kind, entries, unit, height }: Shared & { height: TypedHeight | null }) {
  const locale = useLocale();
  const [shown, setShown] = useState(PART);
  const withBmi = kind === "weight" && height !== null;
  const heads = {
    weight: [t("en", "measurements.table.weight", { unit })],
    blood_pressure: [
      t("en", "measurements.table.systolic"),
      t("en", "measurements.table.diastolic"),
    ],
    heart_rate: [t("en", "measurements.table.heart_rate")],
    // eslint-disable-next-line security/detect-object-injection -- one of three names
  }[kind];
  if (withBmi) heads.push(t("en", "measurements.table.bmi"));
  return (
    <>
      <View>
        {/* Each row says the names of its numbers itself, for who can't see them above it. */}
        <View
          style={styles.row}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[t("en", "measurements.table.date"), ...heads].map((head) => (
            <Text key={head} variant="label" emphasis="secondary" style={styles.cell}>
              {head}
            </Text>
          ))}
        </View>
        {entries.slice(0, shown).map(({ id, reading, measuredOn }) => {
          const day = dayInWords(locale, measuredOn);
          const cells = numbersOf(reading, unit).map(plain);
          const bmi = withBmi ? bmiOfReading(reading, height) : null;
          if (bmi !== null) cells.push(String(bmi));
          return (
            <View
              key={id}
              accessible
              accessibilityLabel={[day, ...cells.map((cell, i) => `${heads.at(i)}: ${cell}`)].join(
                ", ",
              )}
              style={[styles.row, styles.under]}
            >
              {[day, ...cells].map((cell, i) => (
                <Text key={i} variant="bodySmall" style={styles.cell}>
                  {cell}
                </Text>
              ))}
            </View>
          );
        })}
      </View>
      {entries.length > shown ? (
        <Button
          look="quiet"
          label={t("en", "measurements.more")}
          onPress={() => setShown(shown + PART)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  drawing: { flexDirection: "row", gap: space.s2 },
  ticks: { justifyContent: "space-between", alignItems: "flex-end" },
  tick: { justifyContent: "center" },
  number: { lineHeight: 2 * EDGE },
  lines: { flex: 1 },
  ends: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space.s4,
  },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s6, rowGap: space.s1 },
  name: { flexDirection: "row", alignItems: "center", gap: space.s2 },
  row: { flexDirection: "row", gap: space.s3, paddingVertical: space.s2 },
  under: { borderTopWidth: 1, borderTopColor: ink[200] },
  cell: { flex: 1 },
});
