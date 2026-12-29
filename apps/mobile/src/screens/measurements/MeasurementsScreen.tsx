import { t } from "@familia/copy";
import {
  bmiOfReading,
  type Measurement,
  type MeasurementKind,
  type TypedHeight,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { Fragment, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { measurementMarks } from "../../lib/me/records";
import { useGo } from "../../navigation/go";
import {
  Add,
  Button,
  Empty,
  Filters,
  Lead,
  Loading,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useDayInWords,
  useLoad,
  WhenLoaded,
} from "../../ui";

import { Chart, PART } from "./Chart";
import { heightInWords, KINDS, valueAndUnit, valueInWords } from "./words";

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
  // What they measured last, until they choose.
  const kind = chosen ?? loaded.data?.all[0]?.reading.kind ?? "weight";
  // The form begins with the kind that they look at.
  const onAdd = () =>
    go.to("AddMeasurement", { fromList: true, ...(loaded.data?.all.length && { kind }) });
  const add = t("en", "measurements.add");
  return (
    <Screen
      parts
      intro={t("en", "measurements.intro")}
      action={<Add label={t("en", "phone.ui.add")} name={add} onPress={onAdd} />}
      refresh={loaded.refresh}
    >
      <WhenLoaded of={loaded} loading={<Loading as="number" />}>
        {({ all, height }) =>
          all.length === 0 ? (
            <Empty kind="measurements" text={t("en", "phone.num.none")}>
              <Button label={add} onPress={onAdd} />
            </Empty>
          ) : (
            <OfKind
              kind={kind}
              entries={all.filter(({ reading }) => reading.kind === kind)}
              height={height}
              onKind={setChosen}
            />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function OfKind({
  kind,
  entries,
  height,
  onKind,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: Height;
  onKind: (kind: MeasurementKind) => void;
}) {
  const inWords = useDayInWords();
  const [newest] = entries;
  const typed = height === "failed" ? null : height;
  // What has the kind as its key starts again with each, as a chart and with the newest. The line of
  // kinds stays the same one: it keeps its place, and a screen reader stays on what they pressed.
  return (
    <>
      <View style={styles.top}>
        <Filters
          label={t("en", "measurements.which")}
          choices={KINDS.map((value) => ({ value, label: t("en", `measurements.kind.${value}`) }))}
          value={kind}
          onChange={onKind}
        />
        {newest ? (
          <Fragment key={kind}>
            <Lead
              above={t("en", "phone.num.newest")}
              {...valueAndUnit(newest.reading)}
              below={inWords(newest.measuredOn)}
            />
            <Chart kind={kind} entries={entries} height={typed} />
          </Fragment>
        ) : (
          <Empty text={t("en", `measurements.none.${kind}`)} />
        )}
      </View>
      {newest ? <Values key={kind} kind={kind} entries={entries} height={height} /> : null}
    </>
  );
}

function Values({
  kind,
  entries,
  height,
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: Height;
}) {
  const [shown, setShown] = useState(PART);
  return (
    <Part title={t("en", "phone.num.values")}>
      {kind === "weight" ? <AboutBmi height={height} /> : null}
      <Rows>
        {entries.slice(0, shown).map((entry) => (
          <Entry key={entry.id} entry={entry} height={height === "failed" ? null : height} />
        ))}
      </Rows>
      {entries.length > shown ? (
        <Button
          look="quiet"
          label={t("en", "measurements.more")}
          onPress={() => setShown(shown + PART)}
        />
      ) : null}
    </Part>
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
    <View>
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
    </View>
  );
}

/** Pressing it opens the form that changes it, which has all of a long note. */
function Entry({ entry, height }: { entry: Measurement; height: TypedHeight | null }) {
  const inWords = useDayInWords();
  const go = useGo();
  const { id, reading, measuredOn, notes } = entry;
  const bmi = bmiOfReading(reading, height);
  const marks = measurementMarks(entry).join(" · ");
  const more = [bmi === null ? null : t("en", "measurements.bmi", { value: bmi }), notes]
    .filter(Boolean)
    .join(" · ");
  return (
    <Row
      title={inWords(measuredOn)}
      // A mark is never cut off.
      note={marks ? [marks, more].filter(Boolean) : more || undefined}
      value={valueInWords(reading)}
      onPress={() => go.to("ChangeMeasurement", { id })}
    />
  );
}

const styles = StyleSheet.create({ top: { gap: space.s5 } });
