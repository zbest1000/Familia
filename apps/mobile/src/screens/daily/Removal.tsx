import { t, type CopyKey } from "@familia/copy";
import { isNotFound, mayHaveWorked } from "@familia/sdk";
import { space } from "@familia/tokens";
import { useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { whyFailed } from "../../lib/why-failed";
import { Button, Card, Heading, Problem, Text, useBack } from "../../ui";
import { PROBLEM_COLOR } from "../../ui/looks";

import { useHere } from "./use-here";

type Words = Record<
  "open" | "title" | "about" | "yes" | "no" | "failed" | "unsure" | "notYet" | "done",
  CopyKey
>;

/**
 * Deletes something for good, after a question. If the answer gets lost it looks whether the
 * record is still there, and only says what is certain.
 */
export function Removal({
  words,
  disabled = false,
  remove,
  look,
  onGone,
}: {
  words: Words;
  disabled?: boolean;
  remove: () => Promise<unknown>;
  /** Loads it. */
  look: () => Promise<unknown>;
  onGone: () => void;
}) {
  const [isAsking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** The answer was lost, so it may be gone, or still go. */
  const [isUnsure, setUnsure] = useState(false);
  const isHere = useHere();

  function ask(now: boolean) {
    setAsking(now);
    setProblem(null);
    setUnsure(false);
  }
  useBack(() => {
    if (!isAsking || busy) return false;
    ask(false);
    return true;
  });

  function tell(text: string, unsure: boolean) {
    if (!isHere()) return;
    setProblem(text);
    setUnsure(unsure);
    setBusy(false);
    AccessibilityInfo.announceForAccessibility(text);
  }
  function finish() {
    if (!isHere()) return;
    AccessibilityInfo.announceForAccessibility(t("en", words.done));
    onGone();
  }

  /** After a lost answer: only that it is gone is certain. */
  async function lookAgain() {
    setBusy(true);
    setProblem(null);
    try {
      await look();
      tell(t("en", words.notYet), true);
    } catch (err) {
      if (isNotFound(err)) finish();
      else tell(t("en", words.unsure), true);
    }
  }

  async function onYes() {
    setBusy(true);
    setProblem(null);
    try {
      await remove();
    } catch (err) {
      // Gone already is what they wanted, and maybe their own first try.
      if (isNotFound(err)) return finish();
      if (mayHaveWorked(err)) return lookAgain();
      return tell(whyFailed(err, t("en", words.failed)), isUnsure);
    }
    finish();
  }

  if (!isAsking) {
    return (
      <Button
        look="second"
        label={t("en", words.open)}
        disabled={disabled}
        onPress={() => ask(true)}
      />
    );
  }
  return (
    <Card style={styles.card}>
      <Heading>{t("en", words.title)}</Heading>
      <Text>{t("en", words.about)}</Text>
      <Problem text={problem} />
      <View style={styles.buttons}>
        <Button
          look="second"
          // It can't be kept any more if it is being deleted.
          label={t("en", isUnsure ? "action.notNow" : words.no)}
          disabled={busy}
          onPress={() => ask(false)}
        />
        {isUnsure ? (
          <Button
            look="second"
            label={t("en", "record.lookAgain")}
            disabled={busy}
            onPress={() => void lookAgain()}
          />
        ) : null}
        <Button
          label={t("en", words.yes)}
          busy={busy}
          onPress={() => void onYes()}
          style={styles.forGood}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.s3 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  forGood: { backgroundColor: PROBLEM_COLOR },
});
