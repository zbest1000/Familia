import { space } from "@familia/tokens";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Icon, Text } from "../ui";
import { colors } from "../ui/looks";

/** As a `Row`, for `Rows`. It does something here and opens no page, so it has no arrow. */
export function PickRow({
  label,
  note,
  icon,
  disabled = false,
  onPress,
}: {
  label: string;
  note?: string | null;
  /** One of `ICONS`: a sign that belongs to no kind of record. */
  icon?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const color = disabled ? colors.offText : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, note].filter(Boolean).join(", ")}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [
        styles.row,
        (disabled || (pressed && Platform.OS === "ios")) && styles.quiet,
      ]}
    >
      {icon ? <Icon lines={icon} color={color} /> : null}
      <View style={styles.words}>
        <Text strong style={{ color }}>
          {label}
        </Text>
        {note ? (
          <Text variant="bodySmall" emphasis="secondary">
            {note}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s4,
    minHeight: 64,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  words: { flexShrink: 1 },
  quiet: { backgroundColor: colors.soft },
});
