import { space } from "@familia/tokens";
import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { Button, Card, Heading } from "../ui";

/** In place of a form that was saved: what became of it, and where to go from here. */
export function SavedCard({
  text,
  next,
}: {
  text: string;
  /** The first one is the main way on. */
  next: { label: string; onPress: () => void }[];
}) {
  useEffect(() => AccessibilityInfo.announceForAccessibility(text), [text]);
  return (
    <Card style={styles.card}>
      <Heading level={3}>{text}</Heading>
      {next.map(({ label, onPress }, at) => (
        <Button key={label} look={at === 0 ? "main" : "second"} label={label} onPress={onPress} />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s3 } });
