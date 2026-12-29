import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button } from "./Button";
import { Question, type Asked } from "./field-parts";
import { colors, corners, MIN_TARGET, SMALL_TARGET } from "./looks";

/** From this size of text on there are as many lines as it needs. */
const VERY_LARGE = 1.6;

/**
 * A number up to 10, for how much or how well something is. All of them look the same: none is a
 * good or a bad answer. The two ends say in words what they mean.
 */
export function Scale({
  from = 1,
  low,
  high,
  value,
  onChange,
  disabled = false,
  sayClear,
  clear,
  ...asked
}: Asked & {
  from?: 0 | 1;
  /** What the lowest number means, and the highest. */
  low: string;
  high: string;
  /** Undefined: not answered. */
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  disabled?: boolean;
  /** The words of the button that takes the answer back, and all of it for a screen reader. */
  clear?: string;
  sayClear?: string;
}) {
  const { fontScale } = useWindowDimensions();
  const scores = Array.from({ length: 11 - from }, (_, at) => from + at);
  const lines =
    fontScale >= VERY_LARGE
      ? [scores]
      : [scores.filter((score) => score <= 5), scores.filter((score) => score > 5)];
  const nameOf = (score: number) => {
    if (score === from) return `${score} ${low}`;
    return score === 10 ? `${score} ${high}` : String(score);
  };
  return (
    <Question
      {...asked}
      // As high with an answer as without one, so that nothing moves.
      beside={
        <View style={styles.answer}>
          {value === undefined ? null : (
            <>
              <Text variant="value">{t("en", "phone.ui.ofTen", { score: value })}</Text>
              <Button
                look="quiet"
                label={clear ?? t("en", "journal.clear")}
                accessibilityLabel={
                  sayClear ?? t("en", "journal.clear.about", { question: asked.label })
                }
                disabled={disabled}
                onPress={() => onChange(undefined)}
              />
            </>
          )}
        </View>
      }
    >
      <View style={styles.lines}>
        {lines.map((line, at) => (
          <View key={at} style={[styles.line, lines.length === 1 && styles.wraps]}>
            {line.map((score) => (
              <Pressable
                key={score}
                accessibilityRole="radio"
                accessibilityLabel={`${asked.label}: ${nameOf(score)}`}
                accessibilityState={{ checked: score === value, disabled }}
                disabled={disabled}
                onPress={() => onChange(score === value ? undefined : score)}
                style={({ pressed }) => [
                  styles.cell,
                  { minWidth: lines.length === 1 ? SMALL_TARGET * 1.5 : SMALL_TARGET },
                  pressed && styles.pressed,
                  score === value && styles.on,
                  disabled && styles.off,
                ]}
              >
                <Text variant="value" strong={score === value}>
                  {score}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
        {/* Each end says it in its name already. */}
        <View
          style={styles.ends}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text variant="bodySmall" emphasis="secondary" style={styles.end}>
            {low}
          </Text>
          <Text variant="bodySmall" emphasis="secondary" style={styles.end}>
            {high}
          </Text>
        </View>
      </View>
    </Question>
  );
}

const styles = StyleSheet.create({
  answer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.s3,
    minHeight: MIN_TARGET,
  },
  lines: { gap: 6 },
  line: { flexDirection: "row", gap: space.s1 },
  wraps: { flexWrap: "wrap" },
  cell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minHeight: MIN_TARGET,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: corners.answer,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.page,
  },
  pressed: { backgroundColor: colors.soft },
  on: { borderWidth: 2, borderColor: colors.chosenEdge, backgroundColor: colors.chosen },
  off: { backgroundColor: colors.soft, borderColor: colors.hairline },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: space.s4 },
  end: { flexShrink: 1 },
});
