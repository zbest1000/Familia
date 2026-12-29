// How a page says one thing and what is known about it, without a box around it.

import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, isValidElement, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { Heading } from "./Heading";
import { colors, MIN_TARGET } from "./looks";
import { useLargeText } from "./phone";

/**
 * The one thing that a page is about: a number with its unit, or a name. A page has one. If the
 * name is the title of the page, give that page `head="own"`.
 */
export function Lead({
  above,
  number,
  unit,
  name,
  below,
}: {
  /** What it is, in a few words. */
  above?: string | undefined;
  below?: string | undefined;
} & (
  | { number: string; unit?: string | undefined; name?: undefined }
  | { name: string; number?: undefined; unit?: undefined }
)) {
  if (name !== undefined) {
    return (
      <View style={styles.lead}>
        {above ? <Text emphasis="secondary">{above}</Text> : null}
        <Heading level={1}>{name}</Heading>
        {below ? <Text emphasis="secondary">{below}</Text> : null}
      </View>
    );
  }
  return (
    // Read as one: "Weight, 72.5 kg, today".
    <View
      accessible
      accessibilityLabel={[above, [number, unit].filter(Boolean).join(" "), below]
        .filter(Boolean)
        .join(", ")}
      style={styles.lead}
    >
      {above ? <Text emphasis="secondary">{above}</Text> : null}
      <View style={styles.number}>
        <Text variant="number">{number}</Text>
        {unit ? <Text emphasis="secondary">{unit}</Text> : null}
      </View>
      {below ? <Text emphasis="secondary">{below}</Text> : null}
    </View>
  );
}

/** Whether it is a `Fact` that has nothing to say. */
const isNothing = (child: ReactNode) =>
  isValidElement<{ value?: unknown }>(child) && child.type === Fact && !child.props.value;

/** Names and values, with a line between them. A `Fact` without a value is not there. */
export function Facts({ children }: { children: ReactNode }) {
  return (
    <View>
      {Children.toArray(children)
        .filter((child) => !isNothing(child))
        .map((fact, at) => (
          <View key={at} style={[styles.one, at > 0 && styles.under]}>
            {fact}
          </View>
        ))}
    </View>
  );
}

/** A longer one goes below its name. */
const LONG = 24;

/** One name and its value, in `Facts`. */
export function Fact({
  name,
  value,
  about,
  copies = false,
}: {
  name: string;
  value: string | null | undefined;
  /** More about it, below. */
  about?: string | null | undefined;
  /** It can be selected, to be copied. */
  copies?: boolean;
}) {
  const isLarge = useLargeText();
  if (!value) return null;
  const isBelow = isLarge || value.length > LONG;
  return (
    <View accessible={!copies} style={styles.fact}>
      <View style={isBelow ? styles.stacked : styles.beside}>
        <Text emphasis="secondary" {...(!isBelow && { style: styles.name })}>
          {name}
        </Text>
        <Text selectable={copies} variant="value" {...(!isBelow && { style: styles.value })}>
          {value}
        </Text>
      </View>
      {about ? (
        <Text variant="bodySmall" emphasis="secondary">
          {about}
        </Text>
      ) : null}
    </View>
  );
}

/** The last line of a record, such as when it was added. Never a warning. */
export function Closing({ children }: { children: string }) {
  return (
    <Text variant="bodySmall" emphasis="tertiary">
      {children}
    </Text>
  );
}

/** A part of a page with its own title, without a frame. */
export function Part({
  title,
  action,
  children,
}: {
  title: string;
  /** One thing at the right end of the title. */
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.part}>
      <View style={styles.partHead}>
        <View style={styles.partTitle}>
          <Heading>{title}</Heading>
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { gap: space.s1 },
  number: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.s2 },
  one: { minHeight: MIN_TARGET, justifyContent: "center", paddingVertical: space.s3 },
  under: { borderTopWidth: 1, borderTopColor: colors.hairline },
  fact: { gap: space.s1 },
  beside: { flexDirection: "row", justifyContent: "space-between", gap: space.s4 },
  stacked: { gap: 2 },
  name: { flexShrink: 1 },
  value: { flexShrink: 1, textAlign: "right" },
  part: { gap: space.s3 },
  partHead: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    rowGap: space.s2,
  },
  partTitle: { flexGrow: 1, flexShrink: 1, flexBasis: "50%" },
});
