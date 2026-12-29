import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";

import { Button } from "./Button";
import { Question, type Asked } from "./field-parts";
import { colors, corners, MIN_TARGET, SMALL_TARGET } from "./looks";
import { useLargeText } from "./phone";

/** From this size of text on there are as many lines as it needs. */
const VERY_LARGE = 1.6;
/** From here on there is room for more than four large numbers beside each other. */
const WIDE_PAGE = 480;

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
  const { width } = useWindowDimensions();
  const isLarge = useLargeText();
  const isVeryLarge = useLargeText(VERY_LARGE);
  const scores = Array.from({ length: 11 - from }, (_, at) => from + at);
  const inLine = width < WIDE_PAGE ? 4 : 6;
  // Every number has the same room, or some answers would seem to weigh more.
  const lines: (number | null)[][] = isVeryLarge
    ? Array.from({ length: Math.ceil(scores.length / inLine) }, (_, line) =>
        Array.from({ length: inLine }, (__, at) => scores[line * inLine + at] ?? null),
      )
    : [scores.filter((score) => score <= 5), scores.filter((score) => score > 5)];
  const nameOf = (score: number) => {
    if (score === from) return `${score} ${low}`;
    return score === 10 ? `${score} ${high}` : String(score);
  };
  const answer =
    value === undefined ? null : (
      <View style={styles.answer}>
        <Text variant="value">{t("en", "phone.ui.ofTen", { score: value })}</Text>
        <Button
          look="quiet"
          label={clear ?? t("en", "journal.clear")}
          accessibilityLabel={sayClear ?? t("en", "journal.clear.about", { question: asked.label })}
          disabled={disabled}
          onPress={() => onChange(undefined)}
          // It ends where the numbers below it end.
          {...(!isLarge && { style: styles.atEnd })}
        />
      </View>
    );
  return (
    // With large text both don't fit in one line. Then it stands below, where nothing is pushed away
    // from the thumb.
    <Question {...asked} beside={isLarge ? undefined : answer} after={isLarge ? answer : undefined}>
      <View style={styles.lines}>
        {lines.map((line, at) => (
          <View key={at} style={styles.line}>
            {line.map((score, place) =>
              score === null ? (
                <View key={`none ${place}`} style={styles.none} />
              ) : (
                <Pressable
                  key={score}
                  accessibilityRole="radio"
                  accessibilityLabel={`${asked.label}: ${nameOf(score)}`}
                  accessibilityState={{ checked: score === value, disabled }}
                  disabled={disabled}
                  onPress={() => onChange(score === value ? undefined : score)}
                  style={({ pressed }) => [
                    styles.cell,
                    pressed && styles.pressed,
                    score === value && styles.on,
                    disabled && styles.off,
                  ]}
                >
                  <Text variant="value" strong={score === value}>
                    {score}
                  </Text>
                </Pressable>
              ),
            )}
          </View>
        ))}
        {/* Each end says it in its name already. */}
        <View
          style={!isLarge && styles.ends}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {[
            { score: from, words: low },
            { score: 10, words: high },
          ].map(({ score, words }) => (
            <Text
              key={score}
              variant="bodySmall"
              emphasis="secondary"
              style={score === 10 && !isLarge ? styles.last : styles.end}
            >
              {/* In several lines, one can't see which number stands at the end. */}
              {isLarge ? t("en", "phone.ui.end", { score, words }) : words}
            </Text>
          ))}
        </View>
      </View>
    </Question>
  );
}

const styles = StyleSheet.create({
  answer: { flexDirection: "row", alignItems: "center", columnGap: space.s3 },
  atEnd: { justifyContent: "flex-end" },
  lines: { gap: 6 },
  line: { flexDirection: "row", gap: space.s1 },
  cell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: SMALL_TARGET,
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
  last: { flexShrink: 1, textAlign: "right" },
  none: { flex: 1, minWidth: SMALL_TARGET },
});
