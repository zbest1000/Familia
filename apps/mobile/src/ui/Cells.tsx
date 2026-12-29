import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { KindIcon, type Kind } from "./Icon";
import { colors, corners, MIN_TARGET } from "./looks";
import { useLargeText } from "./phone";

/** One of several kinds, to open or to add. Put it in `Cells`. */
export function Cell({
  kind,
  title,
  note,
  onPress,
}: {
  kind: Kind;
  title: string;
  note?: string | undefined;
  onPress: () => void;
}) {
  const isLarge = useLargeText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, note].filter(Boolean).join(", ")}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [
        styles.cell,
        isLarge && styles.wide,
        pressed && Platform.OS === "ios" && styles.pressed,
      ]}
    >
      <KindIcon kind={kind} size={36} />
      <View style={isLarge && styles.words}>
        <Text strong>{title}</Text>
        {note ? (
          <Text variant="bodySmall" emphasis="secondary">
            {note}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Two beside each other, and both as high as the higher one. With large text only one. */
export function Cells({ children }: { children: ReactNode }) {
  const isLarge = useLargeText();
  const cells = Children.toArray(children);
  if (isLarge) return <View style={styles.cells}>{cells}</View>;
  const lines = cells.flatMap((_, at) => (at % 2 === 0 ? [cells.slice(at, at + 2)] : []));
  return (
    <View style={styles.cells}>
      {lines.map((line, at) => (
        <View key={at} style={styles.line}>
          {line.map((cell, side) => (
            <View key={side} style={styles.half}>
              {cell}
            </View>
          ))}
          {line.length < 2 ? <View style={styles.half} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  cells: { gap: space.s3 },
  line: { flexDirection: "row", gap: space.s3 },
  half: { flex: 1 },
  cell: {
    flexGrow: 1,
    gap: space.s3,
    minHeight: MIN_TARGET,
    padding: space.s4 - 2,
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: corners.card,
    backgroundColor: colors.page,
    overflow: "hidden",
  },
  // The tile stands in front of the words, as in a row.
  wide: { flexDirection: "row", alignItems: "center" },
  words: { flex: 1 },
  pressed: { backgroundColor: colors.soft },
});
