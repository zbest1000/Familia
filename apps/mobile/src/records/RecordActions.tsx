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
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { useDrafts } from "../lib/drafts";
import { whyFailed } from "../lib/why-failed";
import { useGo } from "../navigation/go";
import { Button, Card, DateField, Heading, Problem, Text, useBack } from "../ui";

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

/** What was heard about a request: said below the question, or below the buttons once it is over. */
type Outcome = { text: string; isProblem: boolean } | null;

/**
 * What can be done with a record: change it, mark a medication as completed, and remove it. If
 * the answer to one of the last two is lost, it says so, and offers to look again. As on the
 * website.
 */
export function RecordActions({
  kind,
  record,
  reload,
}: {
  kind: RecordKind;
  record: SavedRecord;
  reload: () => Promise<void>;
}) {
  const { id } = record;
  const calls = callsFor(kind);
  const go = useGo();
  const drafts = useDrafts();
  const [asking, setAsking] = useState<"remove" | "complete" | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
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

  function tell(message: CopyKey, isProblem: boolean, text = t("en", message)) {
    setOutcome({ text, isProblem });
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
    AccessibilityInfo.announceForAccessibility(t("en", "left.removal.done"));
    if (isHere.current) go.back();
  }

  /** After a lost answer: only "gone" is certain. */
  async function lookIfRemoved() {
    const now = await look();
    if (now === "gone") return onRemoved();
    tell(now === "unknown" ? "record.removeUnsure" : "record.removeNotYet", true);
    setUnsure(true);
  }

  async function onRemove() {
    try {
      await calls.remove(id);
    } catch (err) {
      if (mayHaveWorked(err)) return lookIfRemoved();
      if (!isNotFound(err)) {
        const failed: CopyKey = "record.removeFailed";
        return tell(failed, true, whyFailed(err, t("en", failed)));
      }
    }
    onRemoved();
  }

  /** The screen shows what is saved now, and the question is over. */
  async function onCompleted(message: CopyKey, isDone: boolean) {
    await reload();
    ask(null);
    tell(message, !isDone);
  }

  async function lookIfCompleted() {
    const now = await look();
    if (now === "gone") return reload();
    if (now !== "unknown" && now.status === "completed") {
      return onCompleted("record.completed", true);
    }
    tell(now === "unknown" ? "record.completeUnsure" : "record.completeNotYet", true);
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
      return tell(failed, true, whyFailed(err, t("en", failed)));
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

  if (asking) {
    const isRemoval = asking === "remove";
    return (
      <Card style={styles.card}>
        <Heading>{t("en", isRemoval ? "record.removeTitle" : "record.completeTitle")}</Heading>
        <Text>
          {t(
            "en",
            isRemoval
              ? "record.removeAbout"
              : `record.completeAbout.${stop.isSaved ? "saved" : "today"}`,
          )}
        </Text>
        {isRemoval ? null : (
          <DateField
            label={t("en", "record.stopped")}
            value={stop.parts}
            onChange={(parts) => {
              setStop({ ...stop, parts });
              setWrongStop(null);
            }}
            problem={wrongStop}
            canBeUnknown
            disabled={busy}
          />
        )}
        <Problem text={outcome?.text ?? null} />
        <Button
          label={t("en", isRemoval ? "record.removeYes" : "action.save")}
          busy={busy}
          onPress={() => void run(isRemoval ? onRemove : onComplete)}
        />
        {isUnsure ? (
          <Button
            look="second"
            label={t("en", "record.lookAgain")}
            disabled={busy}
            onPress={() => void run(isRemoval ? lookIfRemoved : lookIfCompleted)}
          />
        ) : null}
        <Button
          look="second"
          // It can't be kept any more if it is being removed.
          label={t("en", isRemoval && !isUnsure ? "record.removeNo" : "action.notNow")}
          disabled={busy}
          onPress={() => ask(null)}
        />
      </Card>
    );
  }

  const canComplete = kind === "medications" && ["active", "unknown"].includes(record.status);
  return (
    <>
      {outcome?.isProblem ? <Problem text={outcome.text} /> : null}
      {outcome && !outcome.isProblem ? <Text>{outcome.text}</Text> : null}
      <View style={styles.buttons}>
        <Button
          label={t("en", "record.change")}
          onPress={() => go.to(recordRoutes(kind).edit, { kind, id })}
        />
        {canComplete ? (
          <Button
            look="second"
            label={t("en", "record.complete")}
            onPress={() => ask("complete")}
          />
        ) : null}
        <Button look="second" label={t("en", "record.remove")} onPress={() => ask("remove")} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
});
