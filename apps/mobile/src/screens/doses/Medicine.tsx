import { space } from "@familia/tokens";
import { Children, type ReactNode, type RefObject } from "react";
import { StyleSheet, View } from "react-native";

import { Text, useLargeText } from "../../ui";

/**
 * The name of a medication and how much of it, and at the right what became of it or what they can
 * do. That goes below the name if both don't fit, and always with large text: the name of a
 * medication is never squeezed, so no word of it is broken.
 */
export function Medicine({
  name,
  about,
  state,
  ref,
  gap = space.s1,
  children,
}: {
  name: string;
  about: string | null;
  /** What became of it. A screen reader says it with the name, so hide it in `children`. */
  state?: string | undefined;
  ref?: RefObject<View | null>;
  /** Between the name and what is below it. */
  gap?: number;
  children?: ReactNode;
}) {
  const isLarge = useLargeText();
  const beside = Children.toArray(children);
  return (
    <View style={[isLarge ? undefined : styles.line, { rowGap: gap }]}>
      <View
        ref={ref}
        accessible
        accessibilityLabel={[name, about, state].filter(Boolean).join(", ")}
        style={isLarge ? undefined : styles.what}
      >
        <Text strong>{name}</Text>
        {about ? (
          <Text variant="bodySmall" emphasis="secondary">
            {about}
          </Text>
        ) : null}
      </View>
      {beside.length > 0 ? (
        <View style={[styles.beside, isLarge && styles.below]}>{beside}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: space.s3 },
  // Never `flexShrink` here: the only one in a line that grows and shrinks counts as if it had no
  // width at all, so the line would never wrap, and the name would get what is left.
  what: { flexGrow: 1, flexShrink: 0, maxWidth: "100%" },
  // In the middle of each other, wherever they stand.
  beside: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    maxWidth: "100%",
    columnGap: space.s4,
    rowGap: space.s3,
  },
  below: { alignSelf: "flex-start" },
});
