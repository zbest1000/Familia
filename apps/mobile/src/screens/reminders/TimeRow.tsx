import { space } from "@familia/tokens";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { colors, Icon, ICONS, Text } from "../../ui";

import type { ReactNode } from "react";

/**
 * A `Row` with its time always directly below its name. At the right end of a `Row`, two times or
 * "Every 90 minutes" have no room beside the switch, and would go below all of the notes.
 */
export function TimeRow({
  title,
  time,
  notes,
  label,
  onPress,
  beside,
}: {
  title: string;
  time: string;
  notes: string[];
  /** In place of all of the above, for a screen reader. */
  label: string;
  onPress: () => void;
  /** The switch. It is not a part of what the row opens. */
  beside: ReactNode;
}) {
  return (
    <View style={styles.two}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        android_ripple={{ color: colors.hairline }}
        style={({ pressed }) => [styles.row, pressed && Platform.OS === "ios" && styles.pressed]}
      >
        <View style={styles.words}>
          <Text strong>{title}</Text>
          <Text variant="value">{time}</Text>
          {notes.map((note) => (
            <Text key={note} variant="bodySmall" emphasis="secondary">
              {note}
            </Text>
          ))}
        </View>
        <Icon lines={ICONS.goOn} color={colors.chevron} />
      </Pressable>
      <View style={styles.beside}>{beside}</View>
    </View>
  );
}

// As in `Row` of ui.
const styles = StyleSheet.create({
  two: { flexDirection: "row", alignItems: "center" },
  row: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  pressed: { backgroundColor: colors.soft },
  words: { flex: 1, minWidth: 0 },
  beside: { paddingLeft: space.s2, paddingRight: space.s4 },
});
