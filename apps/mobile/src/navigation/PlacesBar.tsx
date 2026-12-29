import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { useMemo, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, ICONS } from "../ui/Icon";
import { colors, corners, looks, MIN_TARGET } from "../ui/looks";
import { Around } from "../ui/page";
import { useKeyboard, useLargeText } from "../ui/phone";

import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";

const HEIGHT = 64;
/** Between the bar and the safe area. */
const BELOW = space.s2;
/** On a phone that is held on its side, a floating bar would hide too much. */
const LOW_SCREEN = 480;
/** The words get no larger than this, so that five of them still fit beside each other. */
const LARGEST = 1.5;

/** Whether it stands below the page, over the whole width, and doesn't float. */
function useIsFlat(): boolean {
  const { height } = useWindowDimensions();
  return useLargeText() || height < LOW_SCREEN;
}

/** Tells a place how much of its lower end the bar takes. Put it around each one. */
export function AboveBar({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets();
  const isFlat = useIsFlat();
  const around = useMemo(
    () => ({ roomBelow: isFlat ? 0 : HEIGHT + BELOW + bottom }),
    [isFlat, bottom],
  );
  return <Around value={around}>{children}</Around>;
}

/** The places at the lower edge: a pill that floats over the page, as on the website. */
export function PlacesBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const isFlat = useIsFlat();
  // It would sit on top of the keyboard, and take the room of the form.
  if (useKeyboard()) return null;

  const places = state.routes.map((route, at) => {
    const isHere = at === state.index;
    const title = String(descriptors[route.key]?.options.title ?? route.name);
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
          adjustsFontSizeToFit
          maxFontSizeMultiplier={LARGEST}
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
  return (
    // What is beside the bar can still be pressed.
    <View pointerEvents="box-none" style={[styles.over, { bottom: bottom + BELOW }]}>
      <View accessibilityRole="tablist" style={[styles.pill, looks.floats]}>
        {places}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  over: { position: "absolute", left: space.s3, right: space.s3, alignItems: "center" },
  pill: {
    flexDirection: "row",
    width: "100%",
    maxWidth: 480,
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
