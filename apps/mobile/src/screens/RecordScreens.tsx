import { t, type CopyKey } from "@familia/copy";
import { bySoonest, isSensitive, partOf, type RecordKind } from "@familia/domain";
import {
  allOf,
  label,
  nameOf,
  testValue,
  textOf,
  type Row as Known,
  type SavedRecord,
} from "@familia/records";
import { space } from "@familia/tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { inOneLine } from "../lib/one-line";
import { sayNext } from "../lib/say-next";
import { useGo } from "../navigation/go";
import { aboutOf, currentTitle, factsOf, isNumber, noteOf } from "../records/about";
import { callsFor } from "../records/calls";
import { EditRecord, goneText } from "../records/EditRecord";
import { OnCareTeam } from "../records/OnCareTeam";
import { OnePage } from "../records/OnePage";
import { RecordActions } from "../records/RecordActions";
import { RecordForm } from "../records/RecordForm";
import { recordRoutes } from "../records/routes";
import { SavedCard } from "../records/SavedCard";
import { useDates } from "../records/use-dates";
import { useRecord, type Found } from "../records/use-record";
import { useShown } from "../records/use-shown";
import {
  Add,
  Button,
  Closing,
  Empty,
  Fact,
  Facts,
  Part,
  Row,
  Rows,
  Screen,
  Text,
  useLargeText,
  useLoad,
  WhenLoaded,
  type Loaded,
} from "../ui";

import { Trend } from "./me/Trend";

import type { ScreenProps } from "../features/types";
import type { Saved } from "../records/use-record-form";
import type { ReactNode } from "react";

type OfKind = ScreenProps<{ kind: RecordKind }>;
type OfOne = ScreenProps<{ kind: RecordKind; id: string }>;

/** The records of one kind: the current ones, and below them the others. */
export function RecordListScreen({ route }: OfKind) {
  const { kind } = route.params;
  const go = useGo();
  const loaded = useLoad(() => callsFor(kind).list(), t("en", `phone.rec.failed.${kind}`));
  const add = t("en", label(kind, "add"));
  const onAdd = () => go.to(recordRoutes(kind).add, { kind });
  return (
    <Screen
      parts
      refresh={loaded.refresh}
      action={<Add label={t("en", "phone.ui.add")} name={add} onPress={onAdd} />}
    >
      <WhenLoaded of={loaded}>
        {(records) =>
          records.length === 0 ? (
            <Empty kind={kind} text={t("en", label(kind, "none"))}>
              <Button label={add} onPress={onAdd} />
            </Empty>
          ) : (
            <Groups kind={kind} records={records} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function Groups({ kind, records }: { kind: RecordKind; records: SavedRecord[] }) {
  const part = (name: "current" | "unsure" | "past") =>
    records.filter((record) => partOf(kind, record) === name);
  const [unsure, past] = [part("unsure"), part("past")];
  // The API gives the latest first. Of what is coming up, people look for the next one.
  const current = kind === "visits" ? part("current").sort(bySoonest) : part("current");
  const rows = (some: SavedRecord[]) => (
    <Rows>
      {some.map((record) => (
        <Item key={record.id} kind={kind} record={record} />
      ))}
    </Rows>
  );
  return (
    <>
      {current.length === records.length ? (
        // The title of the page says all that there is to say.
        rows(current)
      ) : (
        <Part
          title={t(
            "en",
            currentTitle(
              kind,
              records.filter((one) => !isSensitive(one)),
            ),
          )}
        >
          {current.length > 0 ? (
            rows(current)
          ) : (
            <Text emphasis="secondary">{t("en", label(kind, "noCurrent"))}</Text>
          )}
        </Part>
      )}
      {unsure.length > 0 ? (
        <Part title={t("en", kind === "visits" ? "visits.unsure" : "vaccines.unsure")}>
          {rows(unsure)}
        </Part>
      ) : null}
      {past.length > 0 ? <Part title={t("en", label(kind, "past"))}>{rows(past)}</Part> : null}
      {records.some(isSensitive) ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.records.sensitiveHint")}
        </Text>
      ) : null}
    </>
  );
}

/**
 * Of a sensitive one, nothing that it says is here: only what kind it is, and the day it was
 * added, so that several can be told apart.
 */
function Item({ kind, record }: { kind: RecordKind; record: SavedRecord }) {
  const go = useGo();
  const { locale, day } = useDates();
  const isLarge = useLargeText();
  const onPress = () => go.to(recordRoutes(kind).one, { kind, id: record.id });
  if (isSensitive(record)) {
    return (
      <Row
        kind="covered"
        title={t("en", label(kind, "sensitive"))}
        note={t("en", "records.addedOn", { date: day(record.createdAt) })}
        onPress={onPress}
      />
    );
  }
  const about = aboutOf(kind, record);
  return (
    <Row
      title={nameOf(kind, record)}
      note={noteOf(kind, record, about, locale, { isLarge })}
      tag={about.tag}
      onPress={onPress}
    />
  );
}

/** All that is known about one record. A sensitive one says nothing until they press Show. */
export function RecordScreen({ route }: OfOne) {
  const { kind, id } = route.params;
  const loaded = useRecord(kind, id);
  const record = loaded.data?.record;
  if (record) return <OneRecord kind={kind} record={record} loaded={loaded} />;
  return (
    <Screen head="own">
      <WhenLoaded of={loaded}>{(found) => <Empty text={t("en", goneText(found))} />}</WhenLoaded>
    </Screen>
  );
}

function OneRecord({
  kind,
  record,
  loaded,
}: {
  kind: RecordKind;
  record: SavedRecord;
  loaded: Loaded<Found>;
}) {
  const go = useGo();
  const { locale, day } = useDates();
  const isHidden = isSensitive(record);
  const shown = useShown(isHidden);
  const [done, setDone] = useState<string | null>(null);
  // After it was covered, that is long ago.
  useEffect(() => {
    if (!shown.isShown) setDone(null);
  }, [shown.isShown]);
  const { line, rows } = factsOf(kind, record, locale);
  const { state, ...glance } = aboutOf(kind, record, { onItsPage: true });
  const added = day(record.createdAt);
  const isTheirs = record.source === "manual";
  return (
    <OnePage
      about={{
        kind,
        title: nameOf(kind, record),
        // One line, as in the lists.
        line: inOneLine([line, state]),
        ...glance,
      }}
      cover={{ title: label(kind, "sensitive"), about: "phone.records.hidden", addedOn: added }}
      isSensitive={isHidden}
      shown={shown}
      done={done}
    >
      <WhenLoaded of={loaded}>
        {() => (
          <>
            {kind === "results" ? (
              <Result record={record} rows={rows}>
                {(rest) => <Rest record={record} rows={rest} />}
              </Result>
            ) : (
              <Rest record={record} rows={rows} />
            )}
            <OnCareTeam kind={kind} record={record} />
            {record.source === "fhir_import_pending" ? (
              <Button
                look="second"
                label={t("en", "connect.check.goOne")}
                onPress={() => go.to("RecordToCheck", { kind, id: record.id })}
              />
            ) : null}
            <RecordActions kind={kind} record={record} reload={loaded.reload} onDone={setDone} />
            <Closing>
              {t("en", isTheirs ? "phone.rec.addedByYou" : "records.addedOn", { date: added })}
            </Closing>
          </>
        )}
      </WhenLoaded>
    </OnePage>
  );
}

/** What a row says, with what it said before they changed it: always there, right below it. */
const factOf = ({ label: name, value, original }: Known) => (
  <Fact
    key={name}
    name={t("en", name)}
    value={value ?? t("en", "record.emptyNow")}
    about={originalOf(original)}
  />
);

const originalOf = (original: string | null | undefined): string | undefined =>
  original === undefined
    ? undefined
    : original === null
      ? t("en", "record.originalEmpty")
      : t("en", "record.original", { value: original });

/** The name that a doctor typed who wrote it for them. Nobody has checked who that is. */
function useWriter({ id, source }: SavedRecord): string | null {
  const [name, setName] = useState<string | null>(null);
  const isTheirs = source === "clinician_reported";
  useEffect(() => {
    if (!isTheirs) return undefined;
    let isHere = true;
    // Without it, the page still says that a clinician wrote it.
    void api.doctorOfRecord(id).then(
      (found) => isHere && setName(found),
      () => undefined,
    );
    return () => {
      isHere = false;
    };
  }, [id, isTheirs]);
  return isTheirs ? name : null;
}

/** What is known, and where it is from, unless they added it: then the last line says so. */
function Rest({ record, rows }: { record: SavedRecord; rows: Known[] }) {
  const { day } = useDates();
  const { source, verificationStatus, sourceUpdatedAt } = record;
  const isConfirmed = verificationStatus === "confirmed";
  const saysSource = source !== "manual" || isConfirmed;
  const isHidden = isSensitive(record);
  const writer = useWriter(record);
  if (rows.length === 0 && !saysSource && !sourceUpdatedAt && !isHidden) return null;
  return (
    <Facts>
      {rows.map(factOf)}
      {saysSource ? (
        <Fact
          name={t("en", "record.source")}
          value={t("en", `record.source.${source}` as CopyKey)}
          about={isConfirmed ? t("en", "record.confirmed") : undefined}
        />
      ) : null}
      <Fact
        name={t("en", "doctor.record.by")}
        value={writer && t("en", "doctor.inbox.from", { name: writer })}
      />
      <Fact
        name={t("en", "record.sourceUpdated")}
        value={sourceUpdatedAt ? day(sourceUpdatedAt) : null}
      />
      <Fact
        name={t("en", "record.isSensitive")}
        value={isHidden ? t("en", "record.isSensitive.yes") : null}
      />
    </Facts>
  );
}

/** Beside the value: what the lab says about it. */
const LAB: CopyKey[] = ["field.testUnit", "field.testRange", "field.testFlag"];

/**
 * A lab result begins with its value, exactly as they typed it, and what the lab says about it, as
 * it is. We don't say what it means, and nothing here has a color. Then how the test went over
 * time, and then the rest.
 */
function Result({
  record,
  rows,
  children,
}: {
  record: SavedRecord;
  rows: Known[];
  children: (rest: Known[]) => ReactNode;
}) {
  const all = testValue(record);
  const value = all === null ? null : textOf(record, "value").trim();
  // Only behind a number, as in the lists.
  const unit = value === null || value === all ? "" : textOf(record, "unit").trim();
  const known = rows.find((row) => row.label === "field.testValue");
  // One that was taken out is a row, which says what it was.
  const lab = rows.filter((row) => LAB.includes(row.label) || (row === known && value === null));
  const before = originalOf(known?.original);
  const said = t("en", "field.testValue");
  return (
    <>
      {value !== null || lab.length > 0 ? (
        <View style={styles.result}>
          {value === null ? null : (
            <View
              accessible
              accessibilityLabel={[said, `${value} ${unit}`.trim(), before]
                .filter(Boolean)
                .join(", ")}
              style={styles.lead}
            >
              <Text emphasis="secondary">{said}</Text>
              {/* One text, so that a long one goes on in the next line together with its unit. */}
              <Text variant={isNumber(value) ? "number" : "h1"}>
                {value}
                {unit ? <Text emphasis="secondary">{` ${unit}`}</Text> : null}
              </Text>
              {before ? (
                <Text variant="bodySmall" emphasis="secondary">
                  {before}
                </Text>
              ) : null}
            </View>
          )}
          {lab.length > 0 ? <Facts>{lab.map(factOf)}</Facts> : null}
        </View>
      ) : null}
      <Trend key={record.updatedAt} id={record.id} />
      {children(rows.filter((row) => row !== known && !lab.includes(row)))}
    </>
  );
}

const savedText = ({ hasEnded }: Saved) =>
  t("en", hasEnded ? "left.record.ended" : "left.record.saved");

/** The form for a new record. After it, or in its place, that of one that was saved already. */
export function AddRecordScreen({ route }: OfKind) {
  const { kind } = route.params;
  const go = useGo();
  const [saved, setSaved] = useState<Saved | null>(null);
  /** The ID of the one that they change instead of adding another. */
  const [changes, setChanges] = useState<string | null>(null);
  const { one, list } = recordRoutes(kind);
  if (saved) {
    return (
      <Screen head="own">
        <SavedCard
          text={savedText(saved)}
          next={[
            {
              label: t("en", "phone.records.look"),
              onPress: () => go.to(one, { kind, id: saved.id }),
            },
            { label: t("en", "phone.records.addAnother"), onPress: () => setSaved(null) },
            { label: allOf(kind), onPress: () => go.to(list, { kind }) },
          ]}
        />
      </Screen>
    );
  }
  const ways = {
    kind,
    onOpen: setChanges,
    onSaved: (now: Saved) => {
      setChanges(null);
      setSaved(now);
    },
    onDiscarded: () => (changes ? setChanges(null) : go.back()),
  };
  return changes ? (
    <EditRecord key={changes} id={changes} isFromForm {...ways} />
  ) : (
    <RecordForm id={null} loaded={null} {...ways} />
  );
}

/** The form that changes a saved record. */
export function EditRecordScreen({ route }: OfOne) {
  const { kind } = route.params;
  const go = useGo();
  const [id, setId] = useState(route.params.id);
  const [saved, setSaved] = useState<Saved | null>(null);

  function onSaved(now: Saved) {
    // Another one than the screen behind this one shows, or there is more to say than that.
    if (now.hasEnded || now.id !== route.params.id) return setSaved(now);
    sayNext(savedText(now));
    go.back();
  }

  if (saved) {
    const isBehind = saved.id === route.params.id;
    const look = () =>
      isBehind ? go.back() : go.to(recordRoutes(kind).one, { kind, id: saved.id });
    return (
      <Screen head="own">
        <SavedCard
          text={savedText(saved)}
          next={[
            { label: t("en", "phone.records.look"), onPress: look },
            { label: allOf(kind), onPress: () => go.to(recordRoutes(kind).list, { kind }) },
          ]}
        />
      </Screen>
    );
  }
  return (
    <EditRecord
      key={id}
      kind={kind}
      id={id}
      isFromForm={id !== route.params.id}
      onSaved={onSaved}
      onOpen={setId}
      onDiscarded={go.back}
    />
  );
}

const styles = StyleSheet.create({
  result: { gap: space.s4 },
  lead: { gap: space.s1 },
});
