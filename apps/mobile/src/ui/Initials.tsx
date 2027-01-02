import { kind } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { StyleSheet, View } from "react-native";

import { corners } from "./looks";

/** The first letters of a first and a last name, or of the only one. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : [words[0]];
  return ends
    .map((word) => [...(word ?? "")][0] ?? "")
    .join("")
    .toUpperCase();
}

/**
 * Stands for a person, as an icon does for a kind of record. Never alone: their name is beside it, so a
 * screen reader doesn't say it.
 */
export function Initials({ name, size = 44 }: { name: string; size?: 36 | 44 }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size }]}
    >
      {/* It doesn't grow with the text of the phone: two letters would not fit in any more. */}
      <Text variant="bodySmall" strong allowFontScaling={false} style={styles.letters}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

const { soft, deep } = kind.careTeam;
const styles = StyleSheet.create({
  circle: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: corners.pill,
    backgroundColor: soft,
  },
  letters: { color: deep },
});
