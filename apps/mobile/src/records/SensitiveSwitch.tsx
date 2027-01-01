import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { useEffect } from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";

import { Card, Switch, Text } from "../ui";

/**
 * Whether lists hide the name of a record or a document. It is always there, and never in a fold.
 * `suggested`: the word list turned it on. That is said where they can see it, and to a screen
 * reader, because they did not.
 */
export function SensitiveSwitch({
  on,
  suggested,
  isFixed = false,
  disabled = false,
  about = "sensitive.about",
  onChange,
}: {
  on: boolean;
  suggested: boolean;
  /** Documents about mental health are always sensitive. */
  isFixed?: boolean;
  disabled?: boolean;
  /** A document has a title and no name. */
  about?: CopyKey;
  onChange: (on: boolean) => void;
}) {
  const said = isFixed
    ? t("en", "sensitive.always")
    : suggested
      ? t("en", "sensitive.suggested")
      : null;
  useEffect(() => {
    if (said) AccessibilityInfo.announceForAccessibility(said);
  }, [said]);
  return (
    <Card style={styles.card}>
      <Switch
        label={t("en", "sensitive.label")}
        note={t("en", about)}
        isOn={on}
        disabled={isFixed || disabled}
        onChange={onChange}
      />
      {said ? <Text variant="bodySmall">{said}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: space.s1, paddingVertical: space.s3 } });
