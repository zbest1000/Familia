import { t } from "@familia/copy";
import { dayOfDose, doseTimeAt, isUpToDate } from "@familia/domain";
import { FlexWidget, OverlapWidget, SvgWidget } from "react-native-android-widget";

import { keepTime } from "../lib/one-line";
import { clockInWords } from "../screens/daily/words";
import { iconOf } from "../ui/Icon";
import { SKIES, timeAt, type TimeOfDay } from "../ui/Sky";

import { weekdayOf, type Found } from "./dose";
import { heightOf, largest, widthOf } from "./fit";
import { Box, EDGE, groundOf, HIGH, pressable, Words, type Room, type Theme } from "./look";
import { OneLine } from "./OneLine";
import { skyOf } from "./sky-picture";

import type { Here } from "./here";

export type CheckInWords = { words: string; said: string; sky: TimeOfDay };

/** It never says that there was no check-in today: without one, it only asks. */
export function checkInWords(found: Found, { now, zone, locale }: Here): CheckInWords {
  const clock = doseTimeAt(now, zone);
  const sky = timeAt(Number(clock.slice(11, 13)));
  const savedAt = typeof found === "string" ? null : (found.checkIn?.savedAt ?? null);
  const isShown =
    typeof found !== "string" &&
    savedAt !== null &&
    isUpToDate(found, now, zone) &&
    dayOfDose(savedAt) === dayOfDose(clock);
  if (!isShown) {
    return { sky, words: t("en", "widget.checkIn.ask"), said: t("en", "widget.said.checkIn") };
  }
  const when = { day: weekdayOf(locale, savedAt), time: keepTime(clockInWords(locale, savedAt)) };
  return {
    sky,
    words: t("en", "widget.day.saved", when),
    said: t("en", "widget.said.on.saved", when),
  };
}

const START = t("en", "widget.checkIn.start");
const GAP = 8;
/** Beside and above the word in the button. */
const PILL = { wide: 16, high: 5 };
/** The least of the sky that is still one, and not a scrap at the upper edge. */
const leastSky = (height: number) => Math.max(24, height / 5);

/** Starts a check-in. High enough, it has the sky of Home, which stays the same in the dark. */
export function CheckIn({ says, room, theme }: { says: CheckInWords; room: Room; theme: Theme }) {
  const withSky = room.height >= HIGH ? drawSky(says, room) : null;
  if (withSky) return withSky;
  const colors = groundOf(theme);
  // What was saved is not in the lowest one, so it isn't said there either.
  return (
    <FlexWidget
      {...pressable("familia://check-in", t("en", "widget.said.checkIn"))}
      style={{
        ...{ width: "match_parent", height: "match_parent", paddingHorizontal: GAP },
        backgroundColor: colors.ground,
      }}
    >
      <OneLine
        icon={iconOf("checkIns")}
        name={t("en", "widget.checkIn")}
        room={{ ...room, width: room.width - 2 * GAP }}
        colors={colors}
      />
    </FlexWidget>
  );
}

/**
 * Without room for all of it, the button goes before the letters become much smaller: all of the widget
 * is one place to press anyway, and its name for a screen reader stays the same.
 */
function drawSky({ words, said, sky }: CheckInWords, { width, height, fontScale }: Room) {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { near, high, low } = SKIES[sky];
  const inside = width - 2 * EDGE;
  const make = (scale: number, hasStart: boolean) => {
    const pillHigh = heightOf(START, "label", scale, inside) + 2 * PILL.high;
    const pillWide = widthOf(START, "label", scale) + 2 * PILL.wide;
    if (hasStart && pillWide > inside) return null;
    const below = heightOf(words, "h3", scale, inside) + (hasStart ? GAP + pillHigh : 0) + EDGE;
    const skyHigh = height - below;
    if (skyHigh < leastSky(height)) return null;
    return (
      <OverlapWidget
        {...pressable("familia://check-in", said)}
        style={{ width: "match_parent", height: "match_parent", backgroundColor: near as "#000" }}
      >
        <SvgWidget
          svg={skyOf(sky, width, skyHigh)}
          style={{
            ...{ width: "match_parent", height: skyHigh },
            // Android rounds each side to whole dots. What is left beside the picture is sky too.
            backgroundGradient: {
              ...{ from: high as "#000", to: low as "#000", orientation: "TOP_BOTTOM" },
            },
          }}
        />
        <Box
          {...{ width: "match_parent", height: "match_parent", justifyContent: "flex-end" }}
          {...{ paddingHorizontal: EDGE, paddingBottom: EDGE }}
        >
          <Words letters="h3" scale={scale} color="#FFFFFF">
            {words}
          </Words>
          {/* Drawn, and not a second place to press. */}
          {hasStart ? (
            <Box
              {...{ backgroundColor: "#FFFFFF", borderRadius: Math.ceil(pillHigh / 2) }}
              {...{ marginTop: GAP, paddingHorizontal: PILL.wide, paddingVertical: PILL.high }}
            >
              <Words letters="label" scale={scale} color={groundOf("light").words} isWide={false}>
                {START}
              </Words>
            </Box>
          ) : null}
        </Box>
      </OverlapWidget>
    );
  };
  return (
    largest(fontScale, fontScale * 0.85, (scale) => make(scale, true)) ??
    largest(fontScale, fontScale * 0.85, (scale) => make(scale, false)) ??
    largest(fontScale, 0.75, (scale) => make(scale, false))
  );
}
