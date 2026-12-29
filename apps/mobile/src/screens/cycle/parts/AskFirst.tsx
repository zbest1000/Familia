import { space } from "@familia/tokens";
import { useState, type ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";

import { whyFailed } from "../../../lib/why-failed";
import { Button, Heading, Problem, useBack } from "../../../ui";

/**
 * A button for something that can't be undone. It first says what happens, and the way out comes
 * first. The Back button of an Android phone is a way out too.
 */
export function AskFirst({
  open,
  label,
  title,
  children,
  yes,
  no,
  failed,
  onYes,
}: {
  open: string;
  /** What a screen reader says for the button, if there are several alike. */
  label?: string;
  title: string;
  /** What happens. */
  children: ReactNode;
  yes: string;
  no: string;
  /** What to say if `onYes` fails. */
  failed: string;
  onYes: () => Promise<void>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function ask(now: boolean) {
    setAsking(now);
    setProblem(null);
    // The button that was pressed is gone, and a screen reader would say nothing.
    if (now) AccessibilityInfo.announceForAccessibility(title);
  }

  useBack(() => {
    if (!asking) return false;
    if (!busy) ask(false);
    return true;
  });

  async function onConfirm() {
    setBusy(true);
    setProblem(null);
    try {
      await onYes();
      setAsking(false);
    } catch (err) {
      const why = whyFailed(err, failed);
      setProblem(why);
      AccessibilityInfo.announceForAccessibility(why);
    }
    setBusy(false);
  }

  if (!asking) {
    return (
      <Button
        look="second"
        label={open}
        {...(label && { accessibilityLabel: label })}
        onPress={() => ask(true)}
      />
    );
  }
  return (
    <View style={styles.question}>
      <Heading level={3}>{title}</Heading>
      {children}
      <Button look="second" label={no} disabled={busy} onPress={() => ask(false)} />
      <Button look="second" label={yes} busy={busy} onPress={() => void onConfirm()} />
      <Problem text={problem} />
    </View>
  );
}

const styles = StyleSheet.create({ question: { gap: space.s3 } });
