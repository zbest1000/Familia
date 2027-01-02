import { t } from "@familia/copy";
import { looksSensitive, type DoctorNote, type RecordKind } from "@familia/domain";
import { noteRowsOf, noteTextsOf } from "@familia/records";
import { healthProfileProblem, isNotFound, mayHaveWorked } from "@familia/sdk";
import { useState } from "react";
import { View } from "react-native";

import { api } from "../../lib/api";
import { useDates } from "../../lib/me/dates";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { recordRoutes } from "../../records/routes";
import { SensitiveSwitch } from "../../records/SensitiveSwitch";
import { useShown } from "../../records/use-shown";
import {
  Button,
  Buttons,
  Card,
  Empty,
  Fact,
  Facts,
  Heading,
  Part,
  Problem,
  Screen,
  Text,
  useLoad,
  WhenLoaded,
} from "../../ui";
import { WordHere, type Word } from "../family/parts";
import { AskFirst } from "../me/parts";

import { styles } from "./parts";

const why = (err: unknown) =>
  whyNotSurelySaved(err, {
    failed: t("en", "doctor.note.failed"),
    unsure: t("en", "privacy.withdraw.unsure"),
  });

/** What doctors wrote, to check. Only what the person accepts becomes a record. */
export function DoctorNotesScreen() {
  const loaded = useLoad(() => api.doctorNotes(), t("en", "doctor.loadFailed"));
  const [word, setWord] = useState<Word | null>(null);
  /** What they decided here, until the page has loaded that too. It may not be able to. Null: gone. */
  const [decided, setDecided] = useState<ReadonlyMap<string, DoctorNote | null>>(new Map());

  async function decide(id: string, now: DoctorNote | null) {
    setDecided((last) => new Map(last).set(id, now));
    const done = !now
      ? t("en", "doctor.note.dismissed")
      : t("en", now.state === "added" ? "doctor.note.added" : "doctor.note.kept");
    setWord((last) => ({ done, count: (last?.count ?? 0) + 1 }));
    await loaded.refresh();
  }

  return (
    <Screen intro={t("en", "doctor.inbox.intro")} refresh={loaded.refresh} parts>
      <WordHere word={word} />
      <WhenLoaded of={loaded}>
        {(all) => {
          const notes = all.flatMap((note) => {
            const now = decided.get(note.id);
            return now === null ? [] : [now ?? note];
          });
          if (notes.length === 0) {
            return <Empty kind="doctor" text={t("en", "doctor.inbox.none")} />;
          }
          const waiting = notes.filter(({ state }) => state === "waiting");
          const rest = notes.filter(({ state }) => state !== "waiting");
          const list = (some: DoctorNote[]) =>
            some.map((note) => (
              <One
                key={`${note.id} ${note.state}`}
                note={note}
                onDecided={(now) => decide(note.id, now)}
                onUnsure={() => void loaded.refresh()}
              />
            ));
          return (
            <>
              {waiting.length > 0 ? (
                <Part title={t("en", "doctor.inbox.toCheck")}>{list(waiting)}</Part>
              ) : null}
              {rest.length > 0 ? (
                <Part title={t("en", "doctor.inbox.done")}>{list(rest)}</Part>
              ) : null}
            </>
          );
        }}
      </WhenLoaded>
    </Screen>
  );
}

const KINDS = {
  condition: "conditions",
  medication: "medications",
  allergy: "allergies",
  appointment: "visits",
} as const satisfies Partial<Record<DoctorNote["kind"], RecordKind>>;

/** The way to the record that it became. Measurements have only their list. */
function wayTo({ kind, recordId }: DoctorNote): [string, object?] | null {
  if (!recordId || kind === "note") return null;
  if (kind === "measurement") return ["Measurements"];
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const of = KINDS[kind];
  return [recordRoutes(of).one, { kind: of, id: recordId }];
}

function One({
  note,
  onDecided,
  onUnsure,
}: {
  note: DoctorNote;
  onDecided: (now: DoctorNote | null) => Promise<void>;
  onUnsure: () => void;
}) {
  const go = useGo();
  const { locale, moment } = useDates();
  const { id, doctorName, kind, state, content, createdAt } = note;
  const isSuggestion = kind !== "note";
  // A measurement has no such setting.
  const canBeSensitive = isSuggestion && kind !== "measurement";
  const looksSo = content !== null && looksSensitive(...noteTextsOf(content));
  const suggested = canBeSensitive && looksSo;
  // What a doctor wrote is covered as a record is, until they ask for it. Nobody can judge what they
  // don't see, so it can't be added before that.
  const { isShown, show } = useShown(looksSo);
  const [sensitive, setSensitive] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ text: string; isUnsure: boolean } | null>(null);
  const isWaiting = state === "waiting";
  const isAdded = state === "added";
  const way = isAdded ? wayTo(note) : null;
  const what = t("en", `doctor.note.${kind}`);

  async function onAccept() {
    setBusy(true);
    setProblem(null);
    try {
      return await onDecided(await api.acceptDoctorNote(id, sensitive));
    } catch (err) {
      const isFull = (await healthProfileProblem(err)) === "too_many_entries";
      const isUnsure = mayHaveWorked(err);
      setProblem({
        text: isFull ? t("en", "doctor.note.tooManyMeasurements") : why(err),
        isUnsure,
      });
      // It may be a record by now. Then the list says so.
      if (isUnsure) onUnsure();
    }
    return setBusy(false);
  }

  return (
    <Card style={styles.part}>
      <View style={styles.near}>
        <Heading level={3}>{what}</Heading>
        <Text strong>{t("en", "doctor.inbox.from", { name: doctorName })}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {moment(createdAt)}
        </Text>
      </View>
      {!isShown ? (
        <>
          <Text>{t("en", "phone.doctor.note.hidden")}</Text>
          <Button
            look="second"
            label={t("en", "phone.records.show")}
            accessibilityLabel={`${t("en", "phone.records.show")}: ${what}`}
            onPress={show}
          />
        </>
      ) : content?.kind === "note" ? (
        <Text>{content.text}</Text>
      ) : content ? (
        <Facts>
          {noteRowsOf(content, locale).map(({ label, value }) => (
            <Fact key={label} name={t("en", label)} value={value} />
          ))}
        </Facts>
      ) : null}
      {isAdded ? <Text>{t("en", "doctor.note.isAdded")}</Text> : null}
      {isShown && isWaiting && canBeSensitive ? (
        <SensitiveSwitch
          on={sensitive}
          suggested={suggested && sensitive}
          onChange={setSensitive}
          disabled={busy}
        />
      ) : null}
      <Problem text={problem?.text ?? null} isUnsure={problem?.isUnsure ?? false} />
      <Buttons>
        {way ? (
          <Button look="second" label={t("en", "doctor.note.see")} onPress={() => go.to(...way)} />
        ) : null}
        {isShown && isWaiting ? (
          <Button
            look="second"
            label={t("en", isSuggestion ? "doctor.note.add" : "doctor.note.keep")}
            accessibilityLabel={`${t("en", isSuggestion ? "doctor.note.add" : "doctor.note.keep")}: ${what}`}
            busy={busy}
            onPress={() => void onAccept()}
          />
        ) : null}
        <AskFirst
          opener="quiet"
          open={t("en", isWaiting ? "doctor.note.dismiss" : "doctor.note.remove")}
          label={`${t("en", isWaiting ? "doctor.note.dismiss" : "doctor.note.remove")}: ${what}`}
          title={t("en", isAdded ? "doctor.note.remove.sure" : "doctor.note.dismiss.sure")}
          text={t("en", isAdded ? "doctor.note.remove.means" : "doctor.note.dismiss.means")}
          yes={t("en", isWaiting ? "doctor.note.dismiss" : "doctor.note.remove")}
          no={t("en", "doctor.note.dismiss.no")}
          why={why}
          onYes={async () => {
            await api.dismissDoctorNote(id).catch((err: unknown) => {
              if (!isNotFound(err)) throw err;
            });
            await onDecided(null);
          }}
        />
      </Buttons>
    </Card>
  );
}
