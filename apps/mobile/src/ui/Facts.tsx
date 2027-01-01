// How a page says one thing and what is known about it, without a box around it.

import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Children, createContext, isValidElement, useContext, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { Heading } from "./Heading";
import { colors, MIN_TARGET, MOST_WIDE } from "./looks";
import { useLargeText } from "./phone";
import { TitleLine } from "./TitleLine";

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

/** Whether all values stand below their names, because one of them has no room beside it. */
const AllBelow = createContext(false);

/**
 * Names and values, with a line between them. A `Fact` without a value is not there. `alike`: a few
 * that belong together, such as three numbers. If one of the values has no room beside its name, all
 * of them stand below theirs.
 */
export function Facts({ alike = false, children }: { alike?: boolean; children: ReactNode }) {
  const isLong = useIsLong();
  const facts = Children.toArray(children).filter((child) => !isNothing(child));
  const isBelow =
    alike &&
    facts.some(
      (fact) =>
        isValidElement<{ name: string; value: string }>(fact) &&
        fact.type === Fact &&
        isLong(fact.props.name, fact.props.value),
    );
  return (
    <AllBelow value={isBelow}>
      <View>
        {facts.map((fact, at) => (
          <View key={at} style={[styles.one, at > 0 && styles.under]}>
            {fact}
          </View>
        ))}
      </View>
    </AllBelow>
  );
}

/** A longer one goes below its name, and so does one that has no room beside it. */
const LONG = 24;
/** How wide a letter is on average. */
const LETTER = 8.6;

/** Says whether a value has no room beside its name. */
function useIsLong() {
  const { width, fontScale } = useWindowDimensions();
  const room = Math.min(width, MOST_WIDE) - 2 * space.s4 - space.s4;
  return (name: string, value: string) =>
    value.length > LONG || (name.length + value.length) * LETTER * Math.max(1, fontScale) > room;
}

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
  const isLong = useIsLong();
  const areAllBelow = useContext(AllBelow);
  if (!value) return null;
  const isBelow = isLarge || areAllBelow || isLong(name, value);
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
      <TitleLine title={<Heading>{title}</Heading>} action={action} />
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
});
