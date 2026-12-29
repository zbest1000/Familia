import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { useId, useMemo, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Icon, ICONS } from "../ui/Icon";
import { colors, corners, looks, MIN_TARGET } from "../ui/looks";
import { Around } from "../ui/page";
import { useKeyboard, useLargeText } from "../ui/phone";

import { useSaid } from "./use-said";

import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";

const HEIGHT = 64;
/** Between the bar and the safe area. */
const BELOW = space.s2;
/** On a phone that is held on its side, a floating bar would hide too much. */
const LOW_SCREEN = 480;
const MOST_WIDE = 480;
/** How far above the bar the page begins to fade. */
const FADE = space.s4;
/** The words get no larger than this. */
const LARGEST = 1.5;
/** How wide a letter of the bar is at most, on average, as a part of its size. With some air. */
const LETTER = 0.6;

/** Whether it stands below the page, over the whole width, and doesn't float. */
function useIsFlat(): boolean {
  const { height } = useWindowDimensions();
  return useLargeText() || height < LOW_SCREEN;
}

/**
 * How much the words may grow with the text of the phone: as far as the longest one has room, so
 * that all of them have one size.
 */
function useMostGrown(titles: string[]): number {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const isFlat = useIsFlat();
  const bar = isFlat
    ? width - left - right
    : Math.min(MOST_WIDE, width - 2 * space.s3) - 2 * (space.s2 + 1);
  const longest = Math.max(...titles.map((title) => title.length));
  const fits = bar / titles.length / (longest * LETTER * LETTERS.label.fontSize);
  // The phone takes nothing below 1.
  return Math.min(LARGEST, Math.max(1, fits));
}

/** Tells a place how much of its lower end the bar takes. Put it around each one. */
export function AboveBar({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const isFlat = useIsFlat();
  const said = useSaid();
  const around = useMemo(
    () => ({ said, roomBelow: isFlat ? 0 : HEIGHT + BELOW + bottom }),
    [said, isFlat, bottom],
  );
  return <Around value={around}>{children}</Around>;
}

/** The places at the lower edge: a pill that floats over the page, as on the website. */
export function PlacesBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const isFlat = useIsFlat();
  const titles = state.routes.map(({ key, name }) =>
    String(descriptors[key]?.options.title ?? name),
  );
  const mostGrown = useMostGrown(titles);
  // It would sit on top of the keyboard, and take the room of the form.
  if (useKeyboard()) return null;

  const places = state.routes.map((route, at) => {
    const isHere = at === state.index;
    const title = titles.at(at) ?? route.name;
    function onPress() {
      const { defaultPrevented } = navigation.emit({
        type: "tabPress",
        target: route.key,
        canPreventDefault: true,
      });
      if (!isHere && !defaultPrevented) navigation.navigate(route.name, route.params);
    }
    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: isHere }}
        // An iPhone doesn't say by itself that it is one of several.
        accessibilityLabel={
          Platform.OS === "ios"
            ? t("en", "phone.ui.tab", { title, at: at + 1, count: state.routes.length })
            : title
        }
        onPress={onPress}
        style={styles.place}
      >
        <View style={[styles.icon, isHere && styles.here]}>
          <Icon
            lines={ICONS[route.name.toLowerCase() as "home"]}
            color={isHere ? colors.text : colors.textSoft}
          />
        </View>
        <Text
          variant="label"
          strong={isHere}
          numberOfLines={1}
          // Only if a phone draws wider letters than ours. All of them fit as they are.
          adjustsFontSizeToFit
          maxFontSizeMultiplier={mostGrown}
          style={{ color: isHere ? colors.text : colors.textSoft }}
        >
          {title}
        </Text>
      </Pressable>
    );
  });

  if (isFlat) {
    return (
      <View
        accessibilityRole="tablist"
        style={[styles.flat, { paddingBottom: bottom, paddingLeft: left, paddingRight: right }]}
      >
        {places}
      </View>
    );
  }
  const fromEdge = bottom + BELOW;
  return (
    // What is beside the bar can still be pressed.
    <View pointerEvents="box-none" style={[styles.over, { height: fromEdge + HEIGHT + FADE }]}>
      <Fade solid={fromEdge + HEIGHT / 2} />
      <View
        accessibilityRole="tablist"
        style={[styles.pill, looks.floats, { marginBottom: fromEdge }]}
      >
        {places}
      </View>
    </View>
  );
}

/**
 * Behind the bar the page fades out, over the whole width. So no line of it stands in the strip
 * below the bar, where nobody could read it as a whole. `solid` is where nothing is seen any more.
 */
function Fade({ solid }: { solid: number }) {
  const id = useId();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" style={styles.fade}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.page} stopOpacity={0} />
            <Stop offset="1" stopColor={colors.page} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <View style={{ height: solid, backgroundColor: colors.page }} />
    </View>
  );
}

const styles = StyleSheet.create({
  over: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.s3,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  fade: { flex: 1 },
  pill: {
    flexDirection: "row",
    width: "100%",
    maxWidth: MOST_WIDE,
    height: HEIGHT,
    paddingHorizontal: space.s2,
    borderRadius: corners.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.page,
  },
  flat: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.page,
  },
  place: {
    flex: 1,
    minHeight: MIN_TARGET,
    paddingVertical: space.s1,
    alignItems: "center",
    justifyContent: "center",
  },
  icon: {
    width: 56,
    height: 32,
    borderRadius: corners.pill,
    alignItems: "center",
    justifyContent: "center",
    // Always one. Android forgets the round corners if the first ground only comes later.
    backgroundColor: colors.page,
  },
  here: { backgroundColor: colors.waiting },
});
