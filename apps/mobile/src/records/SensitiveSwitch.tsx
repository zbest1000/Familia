import { t } from "@familia/copy";
import { ink, radius, space } from "@familia/tokens";
import { useEffect } from "react";
import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";

import { Text } from "../ui";
import { MIN_TARGET } from "../ui/looks";

/**
 * Whether lists hide the name of a record or a document. `suggested`: the word list turned it
 * on. That is said where they can see it, and to a screen reader, because they did not.
 */
export function SensitiveSwitch({
  on,
  suggested,
  isFixed = false,
  disabled = false,
  onChange,
}: {
  on: boolean;
  suggested: boolean;
  /** Documents about mental health are always sensitive. */
  isFixed?: boolean;
  disabled?: boolean;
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
  const isOff = isFixed || disabled;
  return (
    <View style={styles.frame}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={t("en", "sensitive.label")}
        accessibilityHint={t("en", "sensitive.about")}
        accessibilityState={{ checked: on, disabled: isOff }}
        disabled={isOff}
        onPress={() => onChange(!on)}
        style={styles.row}
      >
        <Text style={styles.label}>{t("en", "sensitive.label")}</Text>
        <View style={[styles.track, on ? styles.trackOn : styles.trackOff]}>
          <View style={[styles.knob, on ? styles.knobOn : styles.knobOff]} />
        </View>
      </Pressable>
      <Text variant="bodySmall" emphasis="secondary">
        {t("en", "sensitive.about")}
      </Text>
      {said ? <Text variant="bodySmall">{said}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderColor: ink[400],
    borderRadius: radius.md,
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  label: { fontWeight: "500", flexShrink: 1 },
  track: { width: 48, height: 28, borderRadius: 14, borderWidth: 1, justifyContent: "center" },
  trackOn: { backgroundColor: ink[900], borderColor: ink[900] },
  trackOff: { backgroundColor: "#FFFFFF", borderColor: ink[500] },
  knob: { width: 20, height: 20, borderRadius: 10, marginHorizontal: 3 },
  knobOn: { backgroundColor: "#FFFFFF", alignSelf: "flex-end" },
  knobOff: { backgroundColor: ink[500], alignSelf: "flex-start" },
});
