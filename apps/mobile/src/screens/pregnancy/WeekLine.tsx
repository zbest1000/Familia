import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { colors, Sun, Text } from "../../ui";

import type { PregnancyProgress } from "@familia/domain";

const WEEKS = 40;
/** The drawing is as wide as the page, and always of this shape. */
const WIDE = 328;
const HIGH = 72;
/** Room for the sun at both ends. */
const SIDE = 14;
const SUN = 26;

/** Where a week stands on the line. A low hill: it goes up slowly and comes down again. */
function placeOf(week: number): { x: number; y: number } {
  const along = (week - 1) / (WEEKS - 1);
  return {
    x: SIDE + along * (WIDE - 2 * SIDE),
    y: 48 - 28 * Math.sin(Math.PI * (0.06 + 0.8 * along)),
  };
}

const text = (number: number) => number.toFixed(1);
const HILL = Array.from({ length: WEEKS }, (_, at) => placeOf(at + 1))
  .map(({ x, y }, at) => `${at === 0 ? "M" : "L"}${text(x)} ${text(y)}`)
  .join("");
const { x: LAST } = placeOf(WEEKS);
const GROUND = `${HILL}L${text(LAST)} ${HIGH}L${SIDE} ${HIGH}Z`;
/** All 40 are alike: none of them is something to reach. */
const MARKS = Array.from({ length: WEEKS }, (_, at) => placeOf(at + 1))
  .map(({ x, y }) => `M${text(x)} ${text(y + 6)}v5`)
  .join("");

const percent = (part: number, of: number) => `${(part / of) * 100}%` as const;

/** One sentence for whoever can't see the line. */
function inWords(weeks: number): string {
  if (weeks === 0) return t("en", "phone.body.weekFirst");
  return t("en", weeks > WEEKS ? "phone.body.weekOver" : "phone.body.weekSaid", { week: weeks });
}

/**
 * The weeks as the line of a hill, with the sun at this one. After week 40 it stays at the end, and
 * the words above say the week. It says nothing about how anyone or anything grows.
 */
export function WeekLine({ weeks }: Pick<PregnancyProgress, "weeks">) {
  const { x, y } = placeOf(Math.min(Math.max(weeks, 1), WEEKS));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={inWords(weeks)}>
      <View style={styles.line}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDE} ${HIGH}`}>
          <Path d={GROUND} fill={colors.soft} />
          <Path d={MARKS} stroke={colors.edge} strokeWidth={1.25} strokeLinecap="round" />
          <Path
            d={HILL}
            fill="none"
            stroke={colors.text}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
        <View style={[styles.sun, { left: percent(x, WIDE), top: percent(y, HIGH) }]}>
          <Sun size={SUN} />
        </View>
      </View>
      <View
        style={styles.ends}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {[1, WEEKS].map((week) => (
          <Text key={week} variant="label" emphasis="secondary">
            {t("en", "phone.body.week", { week })}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { width: "100%", aspectRatio: WIDE / HIGH },
  // Its middle is on the line.
  sun: { position: "absolute", marginLeft: -SUN / 2, marginTop: -SUN / 2 },
  ends: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space.s4,
    paddingTop: space.s1,
  },
});
