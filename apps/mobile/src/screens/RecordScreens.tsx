import { t, type CopyKey } from "@familia/copy";
import { isSensitive, partOf, type RecordKind } from "@familia/domain";
import {
  allOf,
  label,
  marksOf,
  nameOf,
  rowsOf,
  summaryOf,
  type SavedRecord,
} from "@familia/records";
import { useState } from "react";
import { AccessibilityInfo } from "react-native";

import { openWebsite } from "../lib/website";
import { useGo } from "../navigation/go";
import { callsFor } from "../records/calls";
import { Cover } from "../records/Cover";
import { EditRecord } from "../records/EditRecord";
import { Known, knownStyles } from "../records/Known";
import { OnCareTeam } from "../records/OnCareTeam";
import { RecordActions } from "../records/RecordActions";
import { RecordForm } from "../records/RecordForm";
import { recordRoutes } from "../records/routes";
import { SavedCard } from "../records/SavedCard";
import { useDates } from "../records/use-dates";
import { useRecord } from "../records/use-record";
import { useShown } from "../records/use-shown";
import { Button, Card, Empty, Heading, Row, Rows, Screen, Text, useLoad, WhenLoaded } from "../ui";

import { Trend } from "./me/Trend";

import type { ScreenProps } from "../features/types";
import type { Saved } from "../records/use-record-form";

type OfKind = ScreenProps<{ kind: RecordKind }>;
type OfOne = ScreenProps<{ kind: RecordKind; id: string }>;

/** The records of one kind: the current ones, and below them the others. */
export function RecordListScreen({ route }: OfKind) {
  const { kind } = route.params;
  const go = useGo();
  const loaded = useLoad(() => callsFor(kind).list(), t("en", "records.loadFailed"));
  return (
    <Screen>
      <Button
        label={t("en", label(kind, "add"))}
        onPress={() => go.to(recordRoutes(kind).add, { kind })}
      />
      <WhenLoaded of={loaded}>
        {(records) =>
          records.length === 0 ? (
            <Empty text={t("en", label(kind, "none"))} />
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
  return (
    <>
      {records.some(isSensitive) ? (
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.records.sensitiveHint")}
        </Text>
      ) : null}
      <Group
        kind={kind}
        title={label(kind, "current")}
        records={part("current")}
        none={label(kind, "noCurrent")}
      />
      {unsure.length > 0 ? (
        <Group
          kind={kind}
          title={kind === "visits" ? "visits.unsure" : "vaccines.unsure"}
          records={unsure}
        />
      ) : null}
      {past.length > 0 ? <Group kind={kind} title={label(kind, "past")} records={past} /> : null}
    </>
  );
}

function Group({
  kind,
  title,
  records,
  none,
}: {
  kind: RecordKind;
  title: CopyKey;
  records: SavedRecord[];
  /** What to say if there are none. */
  none?: CopyKey;
}) {
  return (
    <>
      <Heading>{t("en", title)}</Heading>
      {records.length > 0 ? (
        <Rows>
          {records.map((record) => (
            <Item key={record.id} kind={kind} record={record} />
          ))}
        </Rows>
      ) : none ? (
        <Text emphasis="secondary">{t("en", none)}</Text>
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
  const isHidden = isSensitive(record);
  const note = isHidden
    ? [t("en", "records.addedOn", { date: day(record.createdAt) })]
    : [...summaryOf(kind, record, locale), ...marksOf(kind, record)];
  return (
    <Row
      title={isHidden ? t("en", label(kind, "sensitive")) : nameOf(kind, record)}
      note={note.join(" · ")}
      onPress={() => go.to(recordRoutes(kind).one, { kind, id: record.id })}
    />
  );
}

/** All that is known about one record. A sensitive one says nothing until they press Show. */
export function RecordScreen({ route }: OfOne) {
  const { kind, id } = route.params;
  const loaded = useRecord(kind, id);
  return (
    <Screen head="own">
      <WhenLoaded of={loaded}>
        {(found) =>
          found.record ? (
            <OneRecord kind={kind} record={found.record} reload={loaded.reload} />
          ) : (
            <Empty text={t("en", found.isKnown ? "record.gone" : "record.notFound")} />
          )
        }
      </WhenLoaded>
    </Screen>
  );
}

function OneRecord({
  kind,
  record,
  reload,
}: {
  kind: RecordKind;
  record: SavedRecord;
  reload: () => Promise<void>;
}) {
  const { locale, day } = useDates();
  const isHidden = isSensitive(record);
  const { isShown, show, hide } = useShown(isHidden);
  const { source, verificationStatus, sourceUpdatedAt, createdAt } = record;
  if (!isShown) {
    return (
      <Cover
        title={label(kind, "sensitive")}
        about="phone.records.hidden"
        addedOn={day(createdAt)}
        onShow={show}
      />
    );
  }
  const marks = marksOf(kind, record, { onItsPage: true });
  return (
    <>
      <Heading level={1}>{nameOf(kind, record)}</Heading>
      {marks.length > 0 ? <Text emphasis="secondary">{marks.join(" · ")}</Text> : null}
      {isHidden ? (
        <Button look="second" label={t("en", "phone.records.hide")} onPress={hide} />
      ) : null}
      <Card style={knownStyles.list}>
        {rowsOf(kind, record, locale).map(({ label: name, value, original }) => (
          <Known
            key={name}
            name={name}
            value={value ?? t("en", "record.emptyNow")}
            {...(original !== undefined && {
              more:
                original === null
                  ? t("en", "record.originalEmpty")
                  : t("en", "record.original", { value: original }),
            })}
          />
        ))}
        <Known
          name="record.source"
          value={t("en", `record.source.${source}` as CopyKey)}
          {...(verificationStatus === "confirmed" && { more: t("en", "record.confirmed") })}
        />
        {sourceUpdatedAt ? (
          <Known name="record.sourceUpdated" value={day(sourceUpdatedAt)} />
        ) : null}
        <Known name="record.added" value={day(createdAt)} />
        {isHidden ? (
          <Known name="record.isSensitive" value={t("en", "record.isSensitive.yes")} />
        ) : null}
      </Card>
      {kind === "results" ? <Trend key={record.updatedAt} id={record.id} /> : null}
      <OnCareTeam kind={kind} record={record} />
      {source === "fhir_import_pending" ? (
        <Button
          look="second"
          role="link"
          label={t("en", "connect.check.goOne")}
          accessibilityHint={t("en", "phone.onWebsite.hint")}
          onPress={() => void openWebsite("/records/connect")}
        />
      ) : null}
      <RecordActions kind={kind} record={record} reload={reload} />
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
      <Screen>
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
  return (
    <Screen {...(changes && { title: t("en", label(kind, "edit")) })}>
      {changes ? (
        <EditRecord key={changes} id={changes} isFromForm {...ways} />
      ) : (
        <RecordForm id={null} loaded={null} {...ways} />
      )}
    </Screen>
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
    AccessibilityInfo.announceForAccessibility(savedText(now));
    go.back();
  }

  if (saved) {
    const isBehind = saved.id === route.params.id;
    const look = () =>
      isBehind ? go.back() : go.to(recordRoutes(kind).one, { kind, id: saved.id });
    return (
      <Screen>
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
    <Screen>
      <EditRecord
        key={id}
        kind={kind}
        id={id}
        isFromForm={id !== route.params.id}
        onSaved={onSaved}
        onOpen={setId}
        onDiscarded={go.back}
      />
    </Screen>
  );
}
