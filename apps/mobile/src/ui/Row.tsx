import { t } from "@familia/copy";
import { ink, radius, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon, ICONS, KindIcon, type Kind } from "./Icon";
import { MIN_TARGET } from "./looks";

/** A row that can be pressed all over. Put it in `Rows`. */
export function Row({
  title,
  note,
  kind,
  onPress,
  opensWebsite = false,
}: {
  title: string;
  /** What is there, in a few words. Never what a sensitive record says. */
  note?: string | undefined;
  /** For the icon in front. */
  kind?: Kind | undefined;
  onPress: () => void;
  /** Says so, because it leaves the app. */
  opensWebsite?: boolean;
}) {
  const mark = opensWebsite ? t("en", "phone.onWebsite") : null;
  return (
    <Pressable
      accessibilityRole={opensWebsite ? "link" : "button"}
      accessibilityLabel={[title, note, mark].filter(Boolean).join(", ")}
      accessibilityHint={opensWebsite ? t("en", "phone.onWebsite.hint") : undefined}
      onPress={onPress}
      android_ripple={{ color: ink[200] }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {kind ? <KindIcon kind={kind} /> : null}
      <View style={styles.words}>
        <Text style={styles.title}>{title}</Text>
        {note ? (
          <Text variant="bodySmall" style={styles.note}>
            {note}
          </Text>
        ) : null}
        {mark ? (
          <Text variant="label" style={styles.note}>
            {mark}
          </Text>
        ) : null}
      </View>
      <Icon lines={opensWebsite ? ICONS.website : ICONS.goOn} color={ink[500]} />
    </Pressable>
  );
}

/** Rows below each other, in one frame, with a line between them. */
export function Rows({ children }: { children: ReactNode }) {
  return (
    <View style={styles.rows}>
      {Children.toArray(children).map((row, at) => (
        <View key={at} style={at > 0 ? styles.line : undefined}>
          {row}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  rows: {
    borderWidth: 1,
    borderColor: ink[200],
    borderRadius: radius.xl,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
  },
  line: { borderTopWidth: 1, borderTopColor: ink[200] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s4,
    minHeight: MIN_TARGET + space.s3,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  pressed: { backgroundColor: ink[50] },
  words: { flex: 1, minWidth: 0 },
  title: { color: ink[900], fontWeight: "500", fontSize: 18, lineHeight: 25 },
  note: { color: ink[600] },
});
