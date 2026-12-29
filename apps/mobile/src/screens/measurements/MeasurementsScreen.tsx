import { t } from "@familia/copy";
import {
  bmiOfReading,
  type Measurement,
  type MeasurementKind,
  type TypedHeight,
} from "@familia/domain";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../../lib/api";
import { marksInLine, measurementMarks } from "../../lib/me/records";
import { inOneLine } from "../../lib/one-line";
import { useIsSlow } from "../../lib/use-is-slow";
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

/**
 * Whether to show the line of kinds. It is there together with the gray shapes, so that nothing moves
 * down when the numbers come, and it stays if they can't be loaded and with each new try. If the
 * answer is soon there and has nothing, the line was never seen.
 */
function useHasKinds({ data, failed }: { data: { all: Measurement[] } | null; failed: unknown }) {
  const isSlow = useIsSlow();
  return data ? data.all.length > 0 : isSlow || failed !== null;
}

/**
 * After they added one, the page shows its kind, or "saved" would stand above another one. Not if
 * they chose a kind themselves meanwhile.
 */
function useAdded(all: Measurement[] | null, show: (kind: MeasurementKind) => void) {
  const known = useRef<Measurement[] | null>(null);
  const isAdding = useRef(false);
  useEffect(() => {
    if (!all) return;
    const before = known.current && new Set(known.current.map(({ id }) => id));
    known.current = all;
    // The first list: nothing in it is new.
    if (!before) return;
    // A health app can bring in some at the same time.
    const added = all.find(({ id, source }) => !before.has(id) && source !== "wearable");
    if (!isAdding.current || !added) return;
    isAdding.current = false;
    show(added.reading.kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what is new in the list counts
  }, [all]);
  return isAdding;
}

export function MeasurementsScreen() {
  const go = useGo();
  const loaded = useLoad(load, t("en", "measurements.loadFailed"));
  const [chosen, setChosen] = useState<MeasurementKind | null>(null);
  const isAdding = useAdded(loaded.data?.all ?? null, setChosen);
  // What they measured last, until they choose.
  const kind = chosen ?? loaded.data?.all[0]?.reading.kind ?? "weight";
  // The form begins with the kind that they look at, also if they chose it before the list is there.
  const known = chosen ?? (loaded.data?.all.length ? kind : null);
  const onAdd = () => {
    isAdding.current = true;
    go.to("AddMeasurement", { fromList: true, ...(known && { kind: known }) });
  };
  const onChoose = (next: MeasurementKind | "") => {
    if (!next) return;
    isAdding.current = false;
    setChosen(next);
  };
  const add = t("en", "measurements.add");
  const hasKinds = useHasKinds(loaded);
  return (
    <Screen
      parts
      intro={t("en", "measurements.intro")}
      action={<Add label={t("en", "phone.ui.add")} name={add} onPress={onAdd} />}
      refresh={loaded.refresh}
    >
      {/* The same ones all the time: a screen reader stays on what they pressed. */}
      {hasKinds ? (
        <View style={styles.kinds}>
          <Filters<MeasurementKind | "">
            label={t("en", "measurements.which")}
            choices={KINDS.map((value) => ({
              value,
              label: t("en", `measurements.kind.${value}`),
            }))}
            // Which one is the newest is not known yet, and then none looks chosen.
            value={loaded.data ? kind : (chosen ?? "")}
            onChange={onChoose}
          />
        </View>
      ) : null}
      <WhenLoaded of={loaded} loading={<Loading as="number" />}>
        {({ all, height }) =>
          all.length === 0 ? (
            <Empty kind="measurements" text={t("en", "phone.num.none")}>
              <Button label={add} onPress={onAdd} />
            </Empty>
          ) : (
            // Each begins again: as a chart, and with the newest.
            <OfKind
              key={kind}
              kind={kind}
              entries={all.filter(({ reading }) => reading.kind === kind)}
              height={height}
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
}: {
  kind: MeasurementKind;
  entries: Measurement[];
  height: Height;
}) {
  const inWords = useDayInWords();
  const [newest] = entries;
  if (!newest) return <Empty text={t("en", `measurements.none.${kind}`)} />;
  return (
    <>
      <View style={styles.top}>
        <Lead
          above={t("en", "phone.num.newest")}
          {...valueAndUnit(newest.reading)}
          below={inWords(newest.measuredOn)}
        />
        <Chart kind={kind} entries={entries} height={height === "failed" ? null : height} />
      </View>
      <Values kind={kind} entries={entries} height={height} />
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
  const marks = marksInLine(measurementMarks(entry));
  const more = inOneLine(
    [bmi === null ? "" : t("en", "measurements.bmi", { value: bmi }), notes ?? ""].filter(Boolean),
  );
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

const styles = StyleSheet.create({
  top: { gap: space.s5 },
  // They belong to what is below them: s5 apart, and not s7 as the parts of the page.
  kinds: { marginBottom: space.s5 - space.s7 },
});
