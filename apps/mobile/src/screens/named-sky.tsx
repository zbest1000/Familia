import { APP_NAME } from "@familia/copy";
import { space } from "@familia/tokens";
import { LETTERS, Text } from "@familia/ui-mobile";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Sky, SKY_HEIGHT, useClockOverSky, useGrown, useTimeOfDay } from "../ui";
import { corners, looks } from "../ui/looks";

/** The room below the name of the app. */
const BELOW_NAME = space.s4;
/** Any lower, and nothing of the picture could be told. */
const LOWEST_PICTURE = 48;

/** The sky has room for more words below than the name of the app needs: this much is cut away. */
const lessBelow = (isLow: boolean) => (isLow ? space.s5 : space.s7) - BELOW_NAME;

/**
 * The sky of this hour with the name of the app, for the pages before the five places: signing in, and
 * the lock. `high`: all of it, below the clock of the phone. Lower than `SKY_HEIGHT` it is drawn
 * smaller, all of it, with its sun, and not cut to the tops of its hills.
 */
export function useNamedSky(high: number) {
  const isLow = high < SKY_HEIGHT;
  const time = useTimeOfDay();
  const { top } = useSafeAreaInsets();
  const grown = useGrown();
  const [all, setAll] = useState(0);
  const scrolled = useRef(0);

  const shown = high + top;
  const name = grown(LETTERS.h2.lineHeight) + BELOW_NAME;
  const picture = isLow ? Math.max(LOWEST_PICTURE, Math.round(high - name)) : SKY_HEIGHT;
  const height = Math.max(0, all - lessBelow(isLow));
  const { signs, ground, moved } = useClockOverSky(time, picture);
  /** Its upper part is cut away. */
  const hidden = Math.max(0, height - shown);
  // The same, but known before anything is drawn, so that the sun doesn't jump.
  const cut = Math.max(0, picture + name - high);
  useEffect(() => moved(scrolled.current + hidden, height), [moved, hidden, height]);

  return {
    signs,
    clockGround: ground,
    onScroll: (y: number) => {
      scrolled.current = y;
      moved(y + hidden, height);
    },
    picture: (
      <View style={[styles.sky, { height: shown }]}>
        {/* At its lower end, so that the name is there with any size of text. */}
        <View style={[styles.lowerEnd, { bottom: -lessBelow(isLow) }]}>
          <Sky time={time} height={picture} cut={cut} onHeight={setAll}>
            <Text variant="h2" style={looks.light}>
              {APP_NAME}
            </Text>
          </Sky>
        </View>
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  sky: {
    overflow: "hidden",
    borderBottomLeftRadius: corners.sheet,
    borderBottomRightRadius: corners.sheet,
  },
  lowerEnd: { position: "absolute", left: 0, right: 0 },
});
