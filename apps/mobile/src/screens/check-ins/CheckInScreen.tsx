import { t } from "@familia/copy";
import { changedSince, isNotFound } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { useDrafts } from "../../lib/drafts";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, SaveButton, Screen, Text, useForm } from "../../ui";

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
import { WhichOne } from "./WhichOne";

import type { ScreenProps } from "../../features/types";
import type { CheckIn } from "@familia/domain";

/** `fromList`: they came from their past check-ins, which are below this screen. */
export function CheckInScreen({ route }: ScreenProps<{ fromList?: boolean }>) {
  const go = useGo();
  // A new form for each check-in, so that it starts without the last one's answers.
  const [done, setDone] = useState(false);
  const toPast = (
    <Button
      look="quiet"
      label={t("en", "journal.seePast")}
      onPress={() => (route.params.fromList ? go.back() : go.to("PastCheckIns"))}
    />
  );
  if (!done) {
    return (
      <Screen intro={t("en", "checkin.intro")}>
        <CheckInForm onSaved={() => setDone(true)} />
        {toPast}
      </Screen>
    );
  }
  return (
    <Screen>
      <Heading>{t("en", "checkin.savedTitle")}</Heading>
      <Card style={styles.card}>
        <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
        <Button label={t("en", "journal.goHome")} onPress={() => go.to("Home")} />
        <Button look="second" label={t("en", "phone.checkIn.new")} onPress={() => setDone(false)} />
        {toPast}
      </Card>
    </Screen>
  );
}

const NAME = "check-in:new";
/** Beside the form, also in memory only: the saved one that they have to choose about. */
const CORRECTED = `${NAME}:corrected`;

/** It is not saved, and this is what to say about that. */
class NotSaved extends Error {}

function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const { all, latest, change, forget } = useDrafts();
  /** The one that this form saved before, if they corrected it on its own screen after that. */
  const corrected = (all.get(CORRECTED)?.values as CheckIn | undefined) ?? null;

  async function save(answers: Answers, tried: { draftId: string; draftTry: number }) {
    /** The saved one that they want to replace with what they entered. */
    const over = latest(CORRECTED).values as CheckIn | undefined;
    try {
      if (over) {
        await api.updateCheckIn(over.id, { ...toSend(answers), ifUpdatedAt: over.updatedAt });
      } else {
        const freeText = answers.freeText.trim() || undefined;
        await api.submitCheckIn({ ...answers, freeText, ...tried });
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
    onSaved,
  });

  function onChange(some: Partial<Answers>) {
    form.set(some);
    // What they write next is another one.
    if (isNothing({ ...form.values, ...some })) forget(CORRECTED);
  }
  function onKeepSaved() {
    forget(CORRECTED);
    form.discard();
    onSaved();
  }

  return (
    <>
      <CheckInFields
        answers={form.values}
        onChange={onChange}
        problem={form.problemOf("freeText")}
        disabled={form.busy}
      />
      {corrected ? (
        <WhichOne
          question={t("en", "journal.again")}
          saved={corrected}
          busy={form.busy}
          problem={form.problem}
          onMine={() => void form.submit()}
          onSaved={onKeepSaved}
        />
      ) : (
        <SaveButton form={form} label={t("en", "journal.save")} />
      )}
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 } });
