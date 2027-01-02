import { space } from "@familia/tokens";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { colors, Icon, ICONS, Text, useLargeText } from "../../ui";

import type { ReactNode } from "react";

/**
 * A `Row` with its time directly below its name, and the days beside the time if there is room. At
 * the right end of a `Row`, two times or "Every 90 minutes" would go below all of the notes. As
 * there, the switch stands below the words with large text. The arrow follows the name: in the
 * middle of the row, beside the switch, it would only take room from the words.
 */
export function TimeRow({
  title,
  time,
  days,
  notes,
  label,
  onPress,
  beside,
}: {
  title: string;
  time: string;
  days: string;
  notes: string[];
  /** In place of all of the above, for a screen reader. */
  label: string;
  onPress: () => void;
  /** The switch. It is not a part of what the row opens. */
  beside: ReactNode;
}) {
  const isLarge = useLargeText();
  return (
    <View style={!isLarge && styles.two}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        android_ripple={{ color: colors.hairline }}
        style={({ pressed }) => [
          styles.row,
          !isLarge && styles.first,
          pressed && Platform.OS === "ios" && styles.pressed,
        ]}
      >
        <View style={styles.name}>
          <Text strong style={styles.words}>
            {title}
          </Text>
          {isLarge ? null : <Icon lines={ICONS.goOn} color={colors.chevron} size={20} />}
        </View>
        <View style={styles.when}>
          <Text variant="value" style={styles.words}>
            {time}
          </Text>
          <Text variant="bodySmall" emphasis="secondary" style={styles.words}>
            {days}
          </Text>
        </View>
        {notes.map((note) => (
          <Text key={note} variant="bodySmall" emphasis="secondary">
            {note}
          </Text>
        ))}
      </Pressable>
      <View style={[styles.beside, isLarge && styles.besideBelow]}>{beside}</View>
    </View>
  );
}

// As in `Row` of ui.
const styles = StyleSheet.create({
  two: { flexDirection: "row", alignItems: "center" },
  first: { flex: 1 },
  row: {
    justifyContent: "center",
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  pressed: { backgroundColor: colors.soft },
  name: { flexDirection: "row", alignItems: "center", gap: space.s1 },
  words: { flexShrink: 1 },
  when: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: space.s3,
  },
  beside: { paddingLeft: space.s2, paddingRight: space.s4 },
  besideBelow: { alignSelf: "flex-end", paddingBottom: space.s2 },
});
