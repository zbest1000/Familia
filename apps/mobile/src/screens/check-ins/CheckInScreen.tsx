import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useState } from "react";
import { StyleSheet } from "react-native";

import { api } from "../../lib/api";
import { whyNotSurelySaved } from "../../lib/why-failed";
import { useGo } from "../../navigation/go";
import { Button, Card, Heading, SaveButton, Screen, Text, useForm } from "../../ui";

import { isNothing, NO_ANSWERS, toSend, whyNoteTooLong } from "./answers";
import { CheckInFields } from "./CheckInFields";

import type { ScreenProps } from "../../features/types";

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

function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const form = useForm({
    name: "check-in:new",
    start: NO_ANSWERS,
    check: (answers) => {
      if (isNothing(answers)) return { field: null, message: t("en", "checkin.nothing") };
      const tooLong = whyNoteTooLong(answers);
      return tooLong ? { field: "freeText", message: tooLong } : null;
    },
    save: ({ freeText, ...answers }, tried) =>
      api.submitCheckIn({ ...answers, freeText: freeText.trim() || undefined, ...tried }),
    // If they corrected it on its own screen or on the website meanwhile.
    update: (id, answers) => api.updateCheckIn(id, toSend(answers)),
    // Other answers with the same ID take the place of the saved ones. Later, or on the next day,
    // they are another check-in.
    correctsFor: 60 * 60 * 1000,
    isEmpty: isNothing,
    explain: (err) =>
      whyNotSurelySaved(err, {
        failed: t("en", "checkin.failed"),
        unsure: t("en", "checkin.unsure"),
      }),
    onSaved,
  });
  return (
    <>
      <CheckInFields
        answers={form.values}
        onChange={form.set}
        problem={form.problemOf("freeText")}
        disabled={form.busy}
      />
      <SaveButton form={form} label={t("en", "journal.save")} />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s4 } });
