import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { useLargeText } from "./phone";

import type { ReactNode } from "react";

/**
 * A title, and at the right end of its line one thing to press. With large text that stands below
 * the title, which then has the whole line, so that no long word is broken.
 */
export function TitleLine({ title, action }: { title: ReactNode; action?: ReactNode }) {
  const isLarge = useLargeText();
  return (
    <View style={isLarge ? styles.below : styles.line}>
      <View style={!isLarge && styles.title}>{title}</View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s2,
  },
  below: { alignItems: "flex-start", gap: space.s3 },
  // It is not squeezed: what has no room beside it goes below.
  title: { flexGrow: 1, flexShrink: 0, maxWidth: "100%" },
});
