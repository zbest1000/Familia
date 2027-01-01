import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { colors, Sun, Text, useLargeText } from "../../ui";

import type { PregnancyProgress } from "@familia/domain";

const WEEKS = 40;
/** The drawing is as wide as the page, and always of this shape. */
const WIDE = 328;
const HIGH = 72;
/**
 * From the edge to the first and to the last mark. Here the ground fades away, and "Week 1" and
 * "Week 40" have their room with the mark above their middle.
 */
const SIDE = 36;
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
/** The hill goes on beyond the line, so that the ground is as wide as the page. */
const [BEFORE, AFTER] = [placeOf(-4), placeOf(WEEKS + 5)];
const GROUND =
  `M0 ${HIGH}V${text(BEFORE.y)}` +
  HILL.replace("M", "L") +
  `L${text(AFTER.x)} ${text(AFTER.y)}H${WIDE}V${HIGH}Z`;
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
  const id = useId();
  const isLarge = useLargeText();
  const { x, y } = placeOf(Math.min(Math.max(weeks, 1), WEEKS));
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={inWords(weeks)}>
      <View style={styles.line}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${WIDE} ${HIGH}`}>
          <Defs>
            {(["left", "right"] as const).map((side) => (
              <LinearGradient
                key={side}
                id={`${id}${side}`}
                x1={side === "left" ? "0" : "1"}
                y1="0"
                x2={side === "left" ? "1" : "0"}
                y2="0"
              >
                <Stop offset="0" stopColor={colors.page} stopOpacity={1} />
                <Stop offset="1" stopColor={colors.page} stopOpacity={0} />
              </LinearGradient>
            ))}
          </Defs>
          <Path d={GROUND} fill={colors.soft} />
          {/* The page itself, thinner and thinner, so that the ground has no hard end. */}
          <Rect x={0} y={0} width={SIDE} height={HIGH} fill={`url(#${id}left)`} />
          <Rect x={WIDE - SIDE} y={0} width={SIDE} height={HIGH} fill={`url(#${id}right)`} />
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
          // Below its mark. Large letters need more room than that.
          <View key={week} style={!isLarge && styles.end}>
            <Text variant="label" emphasis="secondary">
              {t("en", "phone.body.week", { week })}
            </Text>
          </View>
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
    paddingTop: space.s1,
  },
  end: { width: percent(2 * SIDE, WIDE), alignItems: "center" },
});
