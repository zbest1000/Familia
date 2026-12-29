import { t } from "@familia/copy";
import {
  bmiOfReading,
  leastSpan,
  type Measurement,
  type MeasurementKind,
  numbersOf,
  type TypedHeight,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button, colors, LineChart, Text, TitleLine, useDayInWords, useLargeText } from "../../ui";

import { plain, unitOf } from "./words";

import type { Unit } from "./form";

/** As many rows as a list has at first, and with each press on its button. */
export const PART = 30;

type Shared = { kind: MeasurementKind; entries: Measurement[]; unit: Unit };

/**
 * All measurements of one kind over time, as a drawing or as a table with the same numbers.
 * `entries` has the newest first. Nothing in it says which values are good. A single one has none:
 * the number above says it all.
 */
export function Chart({
  kind,
  entries,
  height,
}: Omit<Shared, "unit"> & { height: TypedHeight | null }) {
  const [asTable, setAsTable] = useState(false);
  const [newest] = entries;
  if (entries.length < 2) return null;
  // All in the one that they used last, so that the newest number is as they know it.
  const unit = newest?.reading.kind === "weight" ? newest.reading.typed.unit : "kg";
  return (
    <View style={styles.all}>
      {/* Above both, so that it stays under their finger, and the way back is not below the table. */}
      <TitleLine
        title={
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", `measurements.chart.unit.${kind}`, { unit })}
          </Text>
        }
        action={
          <Button
            look="quiet"
            label={t("en", asTable ? "phone.num.showChart" : "phone.num.showTable")}
            onPress={() => setAsTable(!asTable)}
          />
        }
      />
      {asTable ? (
        <Table {...{ kind, entries, unit, height }} />
      ) : (
        <LineChart
          points={[...entries].reverse().map(({ measuredOn, reading }) => ({
            at: measuredOn,
            values: numbersOf(reading, unit),
          }))}
          names={
            kind === "blood_pressure"
              ? [t("en", "measurements.legend.systolic"), t("en", "measurements.legend.diastolic")]
              : undefined
          }
          format={plain}
          say={(value) => `${plain(value)} ${unitOf(kind, unit)}`}
          leastSpan={leastSpan(kind, unit)}
        />
      )}
    </View>
  );
}

function Table({ kind, entries, unit, height }: Shared & { height: TypedHeight | null }) {
  const inWords = useDayInWords();
  // With large text the columns would be too narrow for a number.
  const isStacked = useLargeText();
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
  // Below each other, each number has room beside its name only without the unit, which is above.
  const short =
    kind === "blood_pressure"
      ? [t("en", "measurements.legend.systolic"), t("en", "measurements.legend.diastolic")]
      : [t("en", `measurements.kind.${kind}`)];
  if (withBmi) {
    for (const names of [heads, short]) names.push(t("en", "measurements.table.bmi"));
  }
  return (
    <View>
      {isStacked ? null : (
        // Each row says the names of its numbers itself, for who can't see them above it.
        <View
          style={styles.row}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[t("en", "measurements.table.date"), ...heads].map((head, i) => (
            <Text key={head} variant="label" emphasis="secondary" style={cellOf(i)}>
              {head}
            </Text>
          ))}
        </View>
      )}
      {entries.slice(0, shown).map(({ id, reading, measuredOn }) => {
        const day = inWords(measuredOn);
        const cells = numbersOf(reading, unit).map(plain);
        const bmi = withBmi ? bmiOfReading(reading, height) : null;
        if (bmi !== null) cells.push(String(bmi));
        const named = cells.map((cell, i) => `${heads.at(i)}: ${cell}`);
        return (
          <View
            key={id}
            accessible
            accessibilityLabel={[day, ...named].join(", ")}
            style={[isStacked ? styles.stacked : styles.row, styles.under]}
          >
            {isStacked ? (
              <>
                <Text strong>{day}</Text>
                {cells.map((cell, i) => (
                  <Text key={i}>{`${short.at(i)}:\u00a0${cell}`}</Text>
                ))}
              </>
            ) : (
              [day, ...cells].map((cell, i) => (
                <Text
                  key={i}
                  variant={i === 0 ? "body" : "value"}
                  emphasis={i === 0 ? "secondary" : "primary"}
                  style={cellOf(i)}
                >
                  {cell}
                </Text>
              ))
            )}
          </View>
        );
      })}
      {entries.length > shown ? (
        <Button
          look="quiet"
          label={t("en", "measurements.more")}
          onPress={() => setShown(shown + PART)}
        />
      ) : null}
    </View>
  );
}

/** The day at the left, and the numbers at the right, where they can be compared. */
const cellOf = (column: number) => (column === 0 ? styles.day : styles.number);

const styles = StyleSheet.create({
  all: { gap: space.s3 },
  row: { flexDirection: "row", alignItems: "flex-end", gap: space.s3, paddingVertical: space.s3 },
  stacked: { gap: 2, paddingVertical: space.s3 },
  under: { borderTopWidth: 1, borderTopColor: colors.hairline },
  day: { flex: 1.4 },
  number: { flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
});
