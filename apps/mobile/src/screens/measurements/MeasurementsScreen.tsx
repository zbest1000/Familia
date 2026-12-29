import { t } from "@familia/copy";
import {
  bmiOfReading,
  type Measurement,
  type MeasurementKind,
  type TypedHeight,
} from "@familia/domain";
import { marksOfMeasurement } from "@familia/records";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { useLocale } from "../../lib/signed-in";
import { useGo } from "../../navigation/go";
import {
  Button,
  Empty,
  Heading,
  OneChoice,
  Rows,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { dayInWords } from "../daily/words";

import { Chart, PART } from "./Chart";
import { heightInWords, KINDS, valueInWords } from "./words";

/** Null if they haven't said one. */
type Height = TypedHeight | null | "failed";

/** Only asked for beside a weight: each look at the health answers is in the activity log. */
async function loadHeight(all: Measurement[]): Promise<Height> {
  if (!all.some(({ reading }) => reading.kind === "weight")) return null;
  try {
    const { heightCm } = (await api.getHealthProfile()).answers;
    return heightCm?.state === "answered" ? heightCm.typed : null;
  } catch {
    return "failed";
  }
}

async function load() {
  const all = await api.listMeasurements();
  return { all, height: await loadHeight(all) };
}

export function MeasurementsScreen() {
  const go = useGo();
  const loaded = useLoad(load, t("en", "measurements.loadFailed"));
  const [chosen, setChosen] = useState<MeasurementKind | null>(null);
  return (
    <Screen intro={t("en", "measurements.intro")}>
      <Button
        label={t("en", "measurements.add")}
        onPress={() => go.to("AddMeasurement", { fromList: true })}
      />
      <WhenLoaded of={loaded}>
        {({ all, height }) => {
          // What they measured last, until they choose.
          const kind = chosen ?? all[0]?.reading.kind ?? "weight";
          const entries = all.filter(({ reading }) => reading.kind === kind);
          return (
            <>
              <OneChoice
                label={t("en", "measurements.which")}
                choices={KINDS.map((value) => ({
                  value,
                  label: t("en", `measurements.kind.${value}`),
                }))}
                value={kind}
                onChange={(value) => value && setChosen(value)}
                needed
              />
              {entries.length === 0 ? (
                <Empty text={t("en", `measurements.none.${kind}`)} />
              ) : (
                // Another one for each kind, so that it starts again as a chart and with the newest.
                <Entries key={kind} kind={kind} entries={entries} height={height} />
              )}
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}

function Entries({
  kind,
  entries,
  height,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: Height;
}) {
  const [shown, setShown] = useState(PART);
  const typed = height === "failed" ? null : height;
  return (
    <>
      <Chart kind={kind} entries={entries} height={typed} />
      <Heading>{t("en", "measurements.list")}</Heading>
      {kind === "weight" ? <AboutBmi height={height} /> : null}
      <Rows>
        {entries.slice(0, shown).map((entry) => (
          <Entry key={entry.id} entry={entry} height={typed} />
        ))}
      </Rows>
      {entries.length > shown ? (
        <Button
          look="second"
          label={t("en", "measurements.more")}
          onPress={() => setShown(shown + PART)}
        />
      ) : null}
    </>
  );
}

function AboutBmi({ height }: { height: Height }) {
  const go = useGo();
  const words = () => {
    if (height === "failed") return t("en", "measurements.bmi.failed");
    if (!height) return t("en", "measurements.bmi.noHeight");
    return t("en", "measurements.bmi.about", { height: heightInWords(height) });
  };
  return (
    <>
      <Text variant="bodySmall" emphasis="secondary">
        {words()}
      </Text>
      {height ? null : (
        <Button
          look="quiet"
          label={t("en", "measurements.bmi.addHeight")}
          onPress={() => go.to("Health")}
        />
      )}
    </>
  );
}

function Entry({ entry, height }: { entry: Measurement; height: TypedHeight | null }) {
  const locale = useLocale();
  const go = useGo();
  const { id, reading, measuredOn, notes } = entry;
  const [value, date] = [valueInWords(reading), dayInWords(locale, measuredOn)];
  const bmi = bmiOfReading(reading, height);
  const marks = marksOfMeasurement(entry);
  return (
    <View style={styles.entry}>
      <View accessible style={styles.words}>
        <Text style={styles.value}>{value}</Text>
        {bmi === null ? null : (
          <Text emphasis="secondary">{t("en", "measurements.bmi", { value: bmi })}</Text>
        )}
        <Text variant="bodySmall" emphasis="secondary">
          {date}
        </Text>
        {marks.length > 0 ? (
          <Text variant="bodySmall" emphasis="secondary">
            {marks.join(" · ")}
          </Text>
        ) : null}
        {notes ? <Text variant="bodySmall">{notes}</Text> : null}
      </View>
      <Button
        look="quiet"
        label={t("en", "measurements.change")}
        accessibilityLabel={t("en", "measurements.changeOne", { value, date })}
        onPress={() => go.to("ChangeMeasurement", { id })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // The button goes below the words if both do not fit, as with large text.
  entry: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space.s4,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  words: { flexShrink: 1, flexGrow: 1, flexBasis: 200 },
  value: { fontWeight: "500", fontSize: 18, lineHeight: 25 },
});
