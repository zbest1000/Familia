import { space } from "@familia/tokens";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";
import { Animated, AppState, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { Fade } from "./Fade";
import { corners, MOST_WIDE } from "./looks";
import { useClockFade } from "./phone";

export type TimeOfDay = "morning" | "day" | "evening" | "night";

/** What the sky looks like at an hour of the clock. As on the website (lib/sky). */
export function timeAt(hour: number): TimeOfDay {
  if (hour < 5 || hour >= 21) return "night";
  if (hour < 10) return "morning";
  return hour < 17 ? "day" : "evening";
}

/**
 * What time of day it is, and again when they come back to the app. A screen that stays, such as
 * Home, gives its `navigation`, so that it is also asked when they come back to it.
 */
export function useTimeOfDay(page?: {
  addListener: (event: "focus", heard: () => void) => () => void;
}): TimeOfDay {
  const [time, setTime] = useState(() => timeAt(new Date().getHours()));
  useEffect(() => {
    const look = () => setTime(timeAt(new Date().getHours()));
    const front = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    const stop = page?.addListener("focus", look);
    return () => {
      front.remove();
      stop?.();
    };
  }, [page]);
  return time;
}

/** The clock and the battery of the phone are over the sky: white on a dark one. */
const isDarkSky = (time: TimeOfDay) => time === "evening" || time === "night";

/** What of the sky is behind the clock of the phone, as the page moves up. */
export type SkyPart = "picture" | "hills" | "words" | "edge" | "gone";

/**
 * `height` is that of all of the sky, with the words, `clock` that of the bar with the clock, and
 * `picture` that of the sky between that bar and the words: see `useSkyHeight`. So the picture ends
 * at `clock + picture`, and once the page has moved by `picture`, all that is left of it is behind
 * the clock. `fades` is how far below the clock the ground behind it fades out: see `useClockFade`.
 * At its `edge` the sky doesn't reach down that far any more.
 */
export function skyPartAt(
  scrolled: number,
  height: number,
  clock: number,
  picture: number,
  fades: number,
): SkyPart {
  // Not measured yet.
  if (height === 0) return "picture";
  if (scrolled >= height - clock) return "gone";
  if (scrolled >= height - clock - fades) return "edge";
  if (scrolled >= picture) return "words";
  // The signs stand in the middle half of the bar. Their upper end is below the pale hills here.
  const signs = scrolled + clock / 4;
  return signs >= clock + picture - NEAREST * (picture / SKY_HEIGHT) ? "hills" : "picture";
}

/** What is behind the clock, and whether it fades out below it. */
export type ClockGround = {
  color: string;
  fades: boolean;
  /** Where the sky ends that it belongs to, from the top of the phone: see `useClockOverSky`. */
  ends?: Animated.Value;
};

/**
 * How the clock stays readable: white or dark signs, and a ground behind them as soon as there are
 * words that would move through them. It fades out below the clock, but not where the sky ends
 * there: a dark fade on the white page would be a smudge.
 */
export function clockOver(
  time: TimeOfDay,
  part: SkyPart,
): { signs: "light" | "dark"; ground?: ClockGround } {
  if (part === "gone") return { signs: "dark", ground: { color: "#FFFFFF", fades: true } };
  if (part === "words" || part === "edge") {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    return { signs: "light", ground: { color: SKIES[time].near, fades: part === "words" } };
  }
  // The hill in front is dark at every time of day. The one at the back is pale by day.
  return { signs: part === "hills" || isDarkSky(time) ? "light" : "dark" };
}

/**
 * The clock over a sky that moves with the page: the color of its signs, and what is behind it.
 * Call `moved` with how much of the sky is above the edge of the phone, and with its whole height.
 */
export function useClockOverSky(time: TimeOfDay, picture: number) {
  const { top } = useSafeAreaInsets();
  const fades = useClockFade();
  const [part, setPart] = useState<SkyPart>("picture");
  const [ends] = useState(() => new Animated.Value(0));
  const moved = useCallback(
    (above: number, height: number) => {
      setPart(skyPartAt(above, height, top, picture, fades));
      ends.setValue(Math.max(0, height - above));
    },
    [top, picture, fades, ends],
  );
  const { signs, ground } = clockOver(time, part);
  // Once the sky is gone, the ground belongs to the page.
  return { signs, moved, ground: ground && part !== "gone" ? { ...ground, ends } : ground };
}

/**
 * The ground behind the clock. That of a sky goes up with its lower end, round corners and all, so it
 * never stands beside them on the white page.
 */
export function BehindClock({ color, fades, ends }: ClockGround) {
  const { top } = useSafeAreaInsets();
  const below = useClockFade();
  const fade = <Fade edge="top" solid={top} fades={fades ? below : 0} color={color} />;
  if (!ends) return fade;
  // Its corners are below what is seen of it, until the end of the sky comes.
  const high = top + below + corners.sheet;
  const along = (outputRange: [number, number]) =>
    ends.interpolate({ inputRange: [0, high], outputRange, extrapolate: "clamp" });
  return (
    <View pointerEvents="none" style={[styles.behindClock, { height: top + below }]}>
      <Animated.View
        style={[styles.foot, { height: high, transform: [{ translateY: along([-high, 0]) }] }]}
      >
        {/* The other way, so that the ground itself stays below the clock. */}
        <Animated.View style={{ height: high, transform: [{ translateY: along([high, 0]) }] }}>
          {fade}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

/** `x` is a part of the width, `y` counts from the top of the picture. None is behind what is `pinned`. */
export const SKIES: Record<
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
    sun: { color: "#ffe0b0", glow: "#ffc48c", x: "71%", y: 108, size: 34 },
  },
  night: {
    high: "#0c1735",
    low: "#46578c",
    far: "#35467a",
    middle: "#202f5c",
    near: "#121c3c",
    sun: { color: "#f1f3f8", glow: "#beccf0", x: "60%", y: 58, size: 24 },
  },
};

/** How high the sky above the words is, below the clock of the phone. */
export const SKY_HEIGHT = 200;
/** Any lower, and the button that is `pinned` would stand on the hills. */
const LOWEST = 120;
/**
 * What else has to fit on Home, so that "Open today's medications" is seen without moving the page:
 * the words of the sky (174), "Today" with five times, now and the button (387), and the bar with
 * the five places (72). A little is left over.
 */
const REST_OF_HOME = 640;
/** How far above the end of the picture the hill in front begins, at the side with the clock. */
const NEAREST = 30;
/** The least between the clock of the phone and the sun or the moon. */
const BELOW_CLOCK = 8;
export const HILLS = 120;
/** From the one at the back to the one in front, in a picture of 400 x 120. */
export const HILL_LINES = {
  far: "M0 58C60 18 110 22 170 48S300 74 400 20V121H0z",
  middle: "M0 88C70 92 120 50 200 58S330 96 400 66V121H0z",
  near: "M0 96C90 74 170 116 260 108S360 92 400 100V121H0z",
} as const;
const STRIP = 96;

/** Still ones, at night. `x` is a part of the width and `y` one of the height. */
const STARS: { x: `${number}%`; y: number; size: number }[] = [
  { x: "9%", y: 0.16, size: 1 },
  { x: "22%", y: 0.34, size: 0.75 },
  { x: "34%", y: 0.11, size: 0.75 },
  { x: "47%", y: 0.26, size: 1 },
  { x: "72%", y: 0.09, size: 0.5 },
  { x: "81%", y: 0.4, size: 0.75 },
  { x: "95%", y: 0.36, size: 0.5 },
];

/** How high the sky of Home is. A low phone has less of it, so that the next thing to do is seen. */
export function useSkyHeight(): number {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  return Math.round(Math.min(SKY_HEIGHT, Math.max(LOWEST, height - top - bottom - REST_OF_HOME)));
}

/**
 * A quiet view that follows the day, with something to read below it, on the nearest hill. That
 * is dark at every time of day, so write in white. It is only a picture: nothing is said by it
 * alone. It goes up to the edge of the phone, so give it to a `Screen` as `top`.
 */
export function Sky({
  time,
  height = SKY_HEIGHT,
  cut = 0,
  onHeight,
  children,
}: {
  time: TimeOfDay;
  /** That of the picture, below the clock of the phone: see `useSkyHeight`. */
  height?: number;
  /** How much of its upper end is not seen, where it stands in a lower frame. */
  cut?: number;
  /** Says how high it is, with the words. */
  onHeight?: (height: number) => void;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { near } = SKIES[time];
  return (
    <View
      onLayout={({ nativeEvent }) => onHeight?.(nativeEvent.layout.height)}
      style={[styles.sky, { backgroundColor: near }]}
    >
      <Picture time={time} height={height} top={top} cut={cut} />
      <View style={[styles.words, height < SKY_HEIGHT && styles.lower]}>{children}</View>
    </View>
  );
}

/** A narrow piece of it without words, such as above "Your check-in is saved". */
export function SkyStrip({ time }: { time: TimeOfDay }) {
  return (
    <View style={styles.strip}>
      <Picture time={time} height={STRIP} />
    </View>
  );
}

/** `top` is the room behind the clock of the phone, which only the sky fills. */
function Picture({
  time,
  height,
  top = 0,
  cut = 0,
}: {
  time: TimeOfDay;
  height: number;
  top?: number;
  cut?: number;
}) {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { high, low, far, middle, near, sun } = SKIES[time];
  const id = useId();
  // The strip is the same picture, only smaller.
  const part = height / SKY_HEIGHT;
  const size = sun.size * part;
  // The whole disc, below the clock and what else an iPhone has there.
  const y = top + (top > 0 ? Math.max(sun.y * part, cut + BELOW_CLOCK + size) : sun.y * part);
  const glow = size * 3.2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: height + top }}
    >
      <Svg width="100%" height={height + top} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={high} />
            <Stop offset="1" stopColor={low} />
          </LinearGradient>
          <RadialGradient id={`${id}glow`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={sun.glow} stopOpacity={0.75} />
            <Stop offset="0.32" stopColor={sun.glow} stopOpacity={0.5} />
            <Stop offset="0.62" stopColor={sun.glow} stopOpacity={0.16} />
            <Stop offset="1" stopColor={sun.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id}sky)`} />
        {time === "night"
          ? STARS.map((star) => (
              <Circle
                key={star.x}
                cx={star.x}
                cy={top + star.y * height}
                r={star.size}
                fill={sun.color}
                opacity={0.8}
              />
            ))
          : null}
        <Circle cx={sun.x} cy={y} r={glow} fill={`url(#${id}glow)`} />
        <Circle cx={sun.x} cy={y} r={size} fill={sun.color} />
      </Svg>
      <Svg
        width="100%"
        height={HILLS * part}
        viewBox="0 0 400 120"
        preserveAspectRatio="none"
        style={styles.hills}
      >
        <Path fill={far} d={HILL_LINES.far} />
        <Path fill={middle} d={HILL_LINES.middle} />
        <Path fill={near} d={HILL_LINES.near} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { overflow: "hidden", borderRadius: corners.card },
  sky: {
    overflow: "hidden",
    borderBottomLeftRadius: corners.sheet,
    borderBottomRightRadius: corners.sheet,
  },
  hills: { position: "absolute", left: 0, right: 0, bottom: 0 },
  behindClock: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
  foot: {
    overflow: "hidden",
    borderBottomLeftRadius: corners.sheet,
    borderBottomRightRadius: corners.sheet,
  },
  // Above the column of the page, also on a tablet, where the sky is wider.
  words: {
    width: "100%",
    maxWidth: MOST_WIDE,
    alignSelf: "center",
    paddingHorizontal: space.s4,
    paddingBottom: space.s7,
    gap: space.s2,
  },
  lower: { paddingBottom: space.s5 },
});
