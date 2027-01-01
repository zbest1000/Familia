import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { KindIcon, type Kind } from "./Icon";
import { colors, corners, MIN_TARGET } from "./looks";
import { useLargeText } from "./phone";
import { Row, Rows } from "./Row";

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
  if (isLarge) return <Row {...{ kind, title, note, onPress }} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, note].filter(Boolean).join(", ")}
      onPress={onPress}
      android_ripple={{ color: colors.hairline }}
      style={({ pressed }) => [styles.cell, pressed && Platform.OS === "ios" && styles.pressed]}
    >
      <KindIcon kind={kind} size={36} />
      <View>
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

/** Two beside each other, and both as high as the higher one. With large text they are `Rows`. */
export function Cells({ children }: { children: ReactNode }) {
  const isLarge = useLargeText();
  const cells = Children.toArray(children);
  if (isLarge) return <Rows>{cells}</Rows>;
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
  pressed: { backgroundColor: colors.soft },
});
