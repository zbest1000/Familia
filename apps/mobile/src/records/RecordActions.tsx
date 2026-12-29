import { t, type CopyKey } from "@familia/copy";
import {
  isBefore,
  partsOfDate,
  todayHere,
  toPartialDate,
  type DateParts,
  type PartialDate,
  type RecordKind,
} from "@familia/domain";
import { draftKey, formOf, problemOf, valueOf, type SavedRecord } from "@familia/records";
import { changedSince, isNotFound, mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View, type Text as RNText } from "react-native";

import { useDrafts } from "../lib/drafts";
import { sayNext } from "../lib/say-next";
import { whyFailed } from "../lib/why-failed";
import { useGo } from "../navigation/go";
import {
  AskSheet,
  Button,
  Buttons,
  Card,
  DateField,
  IntoView,
  Problem,
  readFrom,
  Text,
  useBack,
} from "../ui";

import { callsFor } from "./calls";
import { recordRoutes } from "./routes";

const stopIn = (record: SavedRecord): DateParts =>
  partsOfDate(valueOf(record, "stopDate") as PartialDate);

/** The day they stopped, as it is suggested: one that is saved, unless it was only planned. */
function suggestedStop(record: SavedRecord): { parts: DateParts; isSaved: boolean } {
  const saved = valueOf(record, "stopDate") as PartialDate;
  const today = todayHere();
  if (saved && !isBefore(today, saved.value)) return { parts: stopIn(record), isSaved: true };
  return { parts: partsOfDate({ value: today, precision: "day" }), isSaved: false };
}

/**
 * What can be done with a record: change it, mark a medication as completed, which asks for the
 * day in its place, and remove it, which asks in a sheet. If the answer to one of the last two is
 * lost, it says so, and offers to look again. As on the website.
 */
export function RecordActions({
  kind,
  record,
  reload,
  onDone,
}: {
  kind: RecordKind;
  record: SavedRecord;
  reload: () => Promise<void>;
  /** The page says it at its top, where it changed. Null: it is about something else now. */
  onDone: (text: string | null) => void;
}) {
  const { id } = record;
  const calls = callsFor(kind);
  const go = useGo();
  const drafts = useDrafts();
  const [asking, setAsking] = useState<"remove" | "complete" | null>(null);
  /** What went wrong: said in the question, or above the buttons once that is closed. */
  const [outcome, setOutcome] = useState<string | null>(null);
  /** The answer was lost, so what they asked for may have been done, or still be done. */
  const [isUnsure, setUnsure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stop, setStop] = useState(() => suggestedStop(record));
  const [wrongStop, setWrongStop] = useState<string | null>(null);

  const isHere = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  function ask(now: typeof asking) {
    if (now === "complete") setStop(suggestedStop(record));
    setAsking(now);
    onDone(null);
    setOutcome(null);
    setUnsure(false);
    setWrongStop(null);
  }

  // Back closes the question. While something is sent it does nothing: nobody would hear of it.
  useBack(() => {
    if (!asking) return false;
    if (!busy) ask(null);
    return true;
  });

  function tell(message: CopyKey, text = t("en", message)) {
    setOutcome(text);
    AccessibilityInfo.announceForAccessibility(text);
  }

  /** How it is now. It says nothing about a request that may still be on its way. */
  async function look(): Promise<SavedRecord | "gone" | "unknown"> {
    try {
      return await calls.get(id);
    } catch (err) {
      return isNotFound(err) ? "gone" : "unknown";
    }
  }

  function onRemoved() {
    // What they were changing in it has nowhere to go.
    drafts.forget(draftKey(kind, id));
    const done = t("en", "left.removal.done");
    if (!isHere.current) return AccessibilityInfo.announceForAccessibility(done);
    // The sheet goes before the page does, or an iPhone would leave it over the next one.
    ask(null);
    // Never which one: others can see the list.
    sayNext(done);
    go.back();
  }

  /** After a lost answer: only "gone" is certain. */
  async function lookIfRemoved() {
    const now = await look();
    if (now === "gone") return onRemoved();
    tell(now === "unknown" ? "record.removeUnsure" : "record.removeNotYet");
    setUnsure(true);
  }

  async function onRemove() {
    try {
      await calls.remove(id);
    } catch (err) {
      if (mayHaveWorked(err)) return lookIfRemoved();
      if (!isNotFound(err)) {
        const failed: CopyKey = "record.removeFailed";
        return tell(failed, whyFailed(err, t("en", failed)));
      }
    }
    onRemoved();
  }

  /** The screen shows what is saved now, and the question is over. */
  async function onCompleted(message: CopyKey, isDone: boolean) {
    await reload();
    ask(null);
    if (isDone) onDone(t("en", message));
    else tell(message);
  }

  async function lookIfCompleted() {
    const now = await look();
    if (now === "gone") return reload();
    if (now !== "unknown" && now.status === "completed") {
      return onCompleted("record.completed", true);
    }
    tell(now === "unknown" ? "record.completeUnsure" : "record.completeNotYet");
    setUnsure(true);
  }

  async function onComplete() {
    const saved = formOf(kind, record);
    const completed = {
      ...saved,
      texts: { ...saved.texts, status: "completed" },
      dates: { ...saved.dates, stopDate: stop.parts },
    };
    const found = problemOf(kind, completed, saved);
    if (found) {
      setWrongStop(found.message);
      return AccessibilityInfo.announceForAccessibility(found.message);
    }
    // Only this, and always the date: without it, the API would end a planned one today.
    const stopDate = toPartialDate(stop.parts);
    try {
      const change = { status: "completed", stopDate, ifUpdatedAt: record.updatedAt };
      await calls.update(id, change);
    } catch (err) {
      const now = (await changedSince(err)) as SavedRecord | null;
      if (now) {
        const isThere = now.status === "completed";
        // The same, so it may be their own, of which the answer was lost.
        const isSame = stopDate?.value === toPartialDate(stopIn(now))?.value;
        if (isThere && isSame) return onCompleted("record.completed", true);
        return onCompleted(isThere ? "record.completeThere" : "record.completeChanged", false);
      }
      if (isNotFound(err)) return reload();
      if (mayHaveWorked(err)) return lookIfCompleted();
      const failed: CopyKey = "record.completeFailed";
      return tell(failed, whyFailed(err, t("en", failed)));
    }
    await onCompleted("record.completed", true);
  }

  async function run(work: () => Promise<unknown> | void) {
    if (busy) return;
    setBusy(true);
    setOutcome(null);
    await work();
    if (isHere.current) setBusy(false);
  }

  if (asking === "complete") {
    return (
      <Question title={t("en", "record.completeTitle")}>
        <Text>{t("en", `record.completeAbout.${stop.isSaved ? "saved" : "today"}`)}</Text>
        <DateField
          label={t("en", "record.stopped")}
          value={stop.parts}
          onChange={(parts) => {
            setStop({ ...stop, parts });
            setWrongStop(null);
          }}
          problem={wrongStop}
          quick
          canBeUnknown
          disabled={busy}
        />
        <Problem text={outcome} isUnsure={isUnsure} />
        <Button label={t("en", "action.save")} busy={busy} onPress={() => void run(onComplete)} />
        {isUnsure ? (
          <Button
            look="second"
            label={t("en", "record.lookAgain")}
            disabled={busy}
            onPress={() => void run(lookIfCompleted)}
          />
        ) : null}
        <Button
          look="second"
          label={t("en", "action.notNow")}
          disabled={busy}
          onPress={() => ask(null)}
        />
      </Question>
    );
  }

  const canComplete = kind === "medications" && ["active", "unknown"].includes(record.status);
  return (
    <View style={styles.actions}>
      {asking === null ? <Problem text={outcome} /> : null}
      <Buttons>
        <Button
          label={t("en", "record.change")}
          onPress={() => {
            onDone(null);
            go.to(recordRoutes(kind).edit, { kind, id });
          }}
        />
        {canComplete ? (
          <Button
            look="second"
            label={t("en", "record.complete")}
            onPress={() => ask("complete")}
          />
        ) : null}
      </Buttons>
      <Button look="quiet" label={t("en", "record.remove")} onPress={() => ask("remove")} />
      <AskSheet
        isOpen={asking === "remove"}
        // Never the name of the record: it may be a sensitive one.
        title={t("en", "record.removeTitle")}
        text={t("en", "record.removeAbout")}
        yes={t("en", "record.removeYes")}
        // It can't be kept any more if it is being removed.
        no={t("en", isUnsure ? "action.notNow" : "record.removeNo")}
        busy={busy}
        problem={outcome}
        again={
          isUnsure
            ? { label: t("en", "record.lookAgain"), onPress: () => void run(lookIfRemoved) }
            : undefined
        }
        onYes={() => void run(onRemove)}
        onNo={() => ask(null)}
      />
    </View>
  );
}

/** In place of the buttons. The page goes to it, and a screen reader begins at its title. */
function Question({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<RNText>(null);
  return (
    <IntoView onThere={() => readFrom(heading)}>
      <Card style={styles.card}>
        <Text ref={heading} variant="h2" accessibilityRole="header">
          {title}
        </Text>
        {children}
      </Card>
    </IntoView>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s4 },
  actions: { gap: space.s3 },
});
