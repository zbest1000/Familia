import { t } from "@familia/copy";
import { changedSince, isNotFound } from "@familia/sdk";
import { useRef, useState } from "react";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, SaveFoot, Screen, useForm } from "../../ui";
import { SentNotes } from "../glance/SentNotes";

import {
  answersOf,
  isNothing,
  NO_ANSWERS,
  saysTheSame,
  toSend,
  whyNoteTooLong,
  type Answers,
} from "./answers";
import { CheckInFields } from "./CheckInFields";
import { SavedCheckIn } from "./SavedCheckIn";
import { WhichOne } from "./WhichOne";

import type { ScreenProps } from "../../features/types";
import type { CheckIn } from "@familia/domain";

/**
 * `fromList`: they came from their past check-ins, which are below this screen. `asked`: when a
 * widget or Siri asked for a new one. If this screen is in front with a saved one, it begins anew. One
 * that is being saved goes on, so that they still hear that it was.
 */
export function CheckInScreen({ route }: ScreenProps<{ fromList?: boolean; asked?: number }>) {
  const { fromList = false, asked } = route.params;
  const [saved, setSaved] = useState<CheckIn | null>(null);
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    setLastAsked(asked);
    setSaved(null);
  }
  const { form, corrected, onChange, onKeepSaved } = useCheckIn(setSaved);
  const go = useGo();
  return (
    <Screen
      // What it asks, and after that the one that they did.
      title={t("en", saved ? "journal.one" : "home.checkIn")}
      // One page that becomes another one, so it begins at its top again and is read from there.
      resetOn={saved ? "saved" : "form"}
      {...(saved
        ? { head: "own" }
        : {
            head: "compact",
            intro: t("en", "phone.day.leaveOut"),
            foot: corrected ? null : <SaveFoot form={form} label={t("en", "journal.save")} />,
          })}
    >
      {saved ? (
        <SavedCheckIn saved={saved} fromList={fromList} />
      ) : (
        <>
          <SentNotes about="checkIns" />
          <CheckInFields
            answers={form.values}
            onChange={onChange}
            noteName="freeText"
            problem={form.problemOf("freeText")}
            disabled={form.busy}
          />
          {corrected ? (
            <WhichOne
              question={t("en", "journal.again")}
              saved={corrected}
              busy={form.busy}
              problem={form.problem}
              isUnsure={form.isUnsure}
              onMine={() => void form.submit()}
              onSaved={() => onKeepSaved(corrected)}
            />
          ) : fromList ? null : (
            // What they entered here is still there when they come back.
            <Button
              look="quiet"
              label={t("en", "journal.title")}
              onPress={() => go.to("PastCheckIns")}
            />
          )}
        </>
      )}
    </Screen>
  );
}

const NAME = "check-in:new";
/** Beside the form, also in memory only: the saved one that they have to choose about. */
const CORRECTED = `${NAME}:corrected`;

/** It is not saved, and this is what to say about that. */
class NotSaved extends Error {}

/** The form of a new check-in. `onSaved` gets it as it is saved. */
function useCheckIn(onSaved: (saved: CheckIn) => void) {
  const { all, latest, change, forget } = useDrafts();
  /** The one that this form saved before, if they corrected it on its own screen after that. */
  const corrected = (all.get(CORRECTED)?.values as CheckIn | undefined) ?? null;

  /** What the API said that is saved now. */
  const answer = useRef<CheckIn>(null);

  async function save(answers: Answers, tried: { draftId: string; draftTry: number }) {
    /** The saved one that they want to replace with what they entered. */
    const over = latest(CORRECTED).values as CheckIn | undefined;
    try {
      if (over) {
        answer.current = await api.updateCheckIn(over.id, {
          ...toSend(answers),
          ifUpdatedAt: over.updatedAt,
        });
      } else {
        const freeText = answers.freeText.trim() || undefined;
        answer.current = await api.submitCheckIn({ ...answers, freeText, ...tried });
      }
    } catch (err) {
      if (over && isNotFound(err)) {
        forget(CORRECTED);
        change(NAME, { tried: undefined });
        throw new NotSaved(t("en", "journal.again.gone"));
      }
      const now = (await changedSince(err)) as CheckIn | null;
      if (!now) throw err;
      // If they are the same, it was their own choice, of which the answer was lost.
      if (!saysTheSame(answers, answersOf(now))) {
        change(CORRECTED, { values: now });
        throw new NotSaved(t("en", "journal.again"));
      }
      answer.current = now;
    }
    forget(CORRECTED);
  }

  const form = useForm({
    name: NAME,
    start: NO_ANSWERS,
    check: (answers) => {
      if (isNothing(answers)) return { field: null, message: t("en", "checkin.nothing") };
      const tooLong = whyNoteTooLong(answers);
      return tooLong ? { field: "freeText", message: tooLong } : null;
    },
    save,
    // Other answers with the same ID take the place of the saved ones. Later, or on the next day,
    // they are another check-in.
    correctsFor: 60 * 60 * 1000,
    isEmpty: isNothing,
    explain: (err) =>
      err instanceof NotSaved
        ? err.message
        : whyNotSurelySaved(err, {
            failed: t("en", "checkin.failed"),
            unsure: t("en", "checkin.unsure"),
          }),
    onSaved: () => {
      if (answer.current) onSaved(answer.current);
    },
  });

  function onChange(some: Partial<Answers>) {
    form.set(some);
    // What they write next is another one.
    if (isNothing({ ...form.values, ...some })) forget(CORRECTED);
  }
  function onKeepSaved(saved: CheckIn) {
    forget(CORRECTED);
    form.discard();
    onSaved(saved);
  }
  // Only that no answer came leaves it open. That the saved one was deleted is a clear no.
  const isUnsure = form.isUnsure && form.problem !== t("en", "journal.again.gone");
  return { form: { ...form, isUnsure }, corrected, onChange, onKeepSaved };
}
