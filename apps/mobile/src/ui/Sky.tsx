import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import type { ReactNode } from "react";

export type TimeOfDay = "morning" | "day" | "evening" | "night";

/** What the sky looks like at an hour of the clock. As on the website (lib/sky). */
export function timeAt(hour: number): TimeOfDay {
  if (hour < 5 || hour >= 21) return "night";
  if (hour < 10) return "morning";
  return hour < 17 ? "day" : "evening";
}

/** The clock and the battery of the phone are over the sky: white on a dark one. */
const isDarkSky = (time: TimeOfDay) => time === "evening" || time === "night";

/** What of the sky is behind the clock of the phone, as the page moves up. */
export type SkyPart = "picture" | "hills" | "words" | "gone";

/** `height` is that of all of the sky, with the words, and `clock` that of the bar with the clock. */
export function skyPartAt(scrolled: number, height: number, clock: number): SkyPart {
  // Not measured yet.
  if (height === 0) return "picture";
  if (scrolled >= height - clock) return "gone";
  if (scrolled >= HEIGHT) return "words";
  return scrolled >= HEIGHT - 60 ? "hills" : "picture";
}

/**
 * How the clock stays readable: white or dark signs, and a ground behind them as soon as there are
 * words that would move through them.
 */
export function clockOver(
  time: TimeOfDay,
  part: SkyPart,
): { signs: "light" | "dark"; ground?: string } {
  if (part === "gone") return { signs: "dark", ground: "#FFFFFF" };
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  if (part === "words") return { signs: "light", ground: SKIES[time].near };
  // The hills in front are dark at every time of day.
  return { signs: part === "hills" || isDarkSky(time) ? "light" : "dark" };
}

/** `x` is a part of the width, `y` counts from the top of the picture. */
const SKIES: Record<
  TimeOfDay,
  Record<"high" | "low" | "far" | "middle" | "near", string> & {
    sun: { color: string; glow: string; x: `${number}%`; y: number; size: number };
  }
> = {
  morning: {
    high: "#a9cbd8",
    low: "#fbdcbd",
    far: "#d9a99b",
    middle: "#7d7488",
    near: "#24394b",
    sun: { color: "#fff6e3", glow: "#fff0d6", x: "25%", y: 96, size: 34 },
  },
  day: {
    high: "#8fc3df",
    low: "#e6f3f1",
    far: "#9cc6c4",
    middle: "#4d8a8d",
    near: "#17474f",
    sun: { color: "#fffbea", glow: "#fffae2", x: "67%", y: 62, size: 34 },
  },
  evening: {
    high: "#56498a",
    low: "#f4a988",
    far: "#b4657f",
    middle: "#633f70",
    near: "#2a2148",
    sun: { color: "#ffe0b0", glow: "#ffc48c", x: "79%", y: 108, size: 34 },
  },
  night: {
    high: "#0c1735",
    low: "#46578c",
    far: "#35467a",
    middle: "#202f5c",
    near: "#121c3c",
    sun: { color: "#f1f3f8", glow: "#beccf0", x: "80%", y: 54, size: 24 },
  },
};

const HEIGHT = 190;
const HILLS = 120;

/**
 * A quiet view that follows the day, with something to read below it, on the nearest hill. That
 * is dark at every time of day, so write in white. It is only a picture: nothing is said by it
 * alone. It goes up to the edge of the phone, so give it to a `Screen` as `top`.
 */
export function Sky({
  time,
  onHeight,
  children,
}: {
  time: TimeOfDay;
  /** Says how high it is, with the words. */
  onHeight?: (height: number) => void;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { high, low, far, middle, near, sun } = SKIES[time];
  const height = HEIGHT + top;
  return (
    <View
      onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height)}
      style={[styles.sky, { backgroundColor: near }]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ height }}
      >
        <Svg width="100%" height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={high} />
              <Stop offset="1" stopColor={low} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#sky)" />
          <Circle cx={sun.x} cy={sun.y + top} r={sun.size + 32} fill={sun.glow} opacity={0.18} />
          <Circle cx={sun.x} cy={sun.y + top} r={sun.size + 14} fill={sun.glow} opacity={0.3} />
          <Circle cx={sun.x} cy={sun.y + top} r={sun.size} fill={sun.color} />
        </Svg>
        <Svg
          width="100%"
          height={HILLS}
          viewBox="0 0 400 120"
          preserveAspectRatio="none"
          style={styles.hills}
        >
          <Path fill={far} d="M0 58C60 18 110 22 170 48S300 74 400 20V121H0z" />
          <Path fill={middle} d="M0 88C70 92 120 50 200 58S330 96 400 66V121H0z" />
          <Path fill={near} d="M0 96C90 74 170 116 260 108S360 92 400 100V121H0z" />
        </Svg>
      </View>
      <View style={styles.words}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { overflow: "hidden", borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  hills: { position: "absolute", left: 0, right: 0, bottom: 0 },
  words: { paddingHorizontal: space.s4, paddingBottom: space.s7, gap: space.s2 },
});
