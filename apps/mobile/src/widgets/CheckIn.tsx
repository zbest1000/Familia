import { t } from "@familia/copy";
import { dayOfDose, doseTimeAt, isUpToDate } from "@familia/domain";
import { FlexWidget, OverlapWidget, SvgWidget } from "react-native-android-widget";

import { keepTime } from "../lib/one-line";
import { clockInWords } from "../screens/daily/words";
import { iconOf } from "../ui/Icon";
import { HILL_LINES, HILLS, SKIES, SKY_HEIGHT, timeAt, type TimeOfDay } from "../ui/Sky";

import { weekdayOf, type Found } from "./dose";
import { heightOf, largest, widthOf } from "./fit";
import { Box, EDGE, groundOf, HIGH, pressable, Words, type Room, type Theme } from "./look";
import { OneLine } from "./OneLine";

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
/** The least of the sky that is still one. */
const LEAST_SKY = 16;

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

function drawSky({ words, said, sky }: CheckInWords, { width, height, fontScale }: Room) {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { near } = SKIES[sky];
  const inside = width - 2 * EDGE;
  return largest(fontScale, 0.75, (scale) => {
    const pillHigh = heightOf(START, "label", scale, inside) + 2 * PILL.high;
    const pillWide = widthOf(START, "label", scale) + 2 * PILL.wide;
    const below = heightOf(words, "h3", scale, inside) + GAP + pillHigh + EDGE;
    if (pillWide > inside || height - below < LEAST_SKY) return null;
    return (
      <OverlapWidget
        {...pressable("familia://check-in", said)}
        style={{ width: "match_parent", height: "match_parent", backgroundColor: near as "#000" }}
      >
        <SvgWidget
          svg={skyOf(sky, width, height - below)}
          style={{ width: "match_parent", height: height - below }}
        />
        <Box
          {...{ width: "match_parent", height: "match_parent", justifyContent: "flex-end" }}
          {...{ paddingHorizontal: EDGE, paddingBottom: EDGE }}
        >
          <Words letters="h3" scale={scale} color="#FFFFFF">
            {words}
          </Words>
          {/* Drawn, and not a second place to press. */}
          <Box
            {...{ backgroundColor: "#FFFFFF", borderRadius: Math.ceil(pillHigh / 2) }}
            {...{ marginTop: GAP, paddingHorizontal: PILL.wide, paddingVertical: PILL.high }}
          >
            <Words letters="label" scale={scale} color={groundOf("light").words} isWide={false}>
              {START}
            </Words>
          </Box>
        </Box>
      </OverlapWidget>
    );
  });
}

/** The same picture as in `Sky`, without its stars: here they would be dust. */
function skyOf(time: TimeOfDay, width: number, height: number): string {
  // eslint-disable-next-line security/detect-object-injection -- one of four names
  const { high, low, far, middle, near, sun } = SKIES[time];
  const part = height / SKY_HEIGHT;
  const x = (Number.parseInt(sun.x, 10) / 100) * width;
  const size = Math.max(sun.size * part, 6);
  const [y, glow] = [sun.y * part, size * 3.2];
  const stops = [
    [0, 0.75],
    [0.32, 0.5],
    [0.62, 0.16],
    [1, 0],
  ].map(
    ([at, opacity]) => `<stop offset="${at}" stop-color="${sun.glow}" stop-opacity="${opacity}"/>`,
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">`,
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0" stop-color="${high}"/><stop offset="1" stop-color="${low}"/></linearGradient>`,
    `<radialGradient id="glow" cx="50%" cy="50%" r="50%">${stops.join("")}</radialGradient></defs>`,
    `<rect width="${width}" height="${height}" fill="url(#sky)"/>`,
    `<circle cx="${x}" cy="${y}" r="${glow}" fill="url(#glow)"/>`,
    `<circle cx="${x}" cy="${y}" r="${size}" fill="${sun.color}"/>`,
    `<g transform="translate(0 ${height - HILLS * part}) scale(${width / 400} ${part})">`,
    `<path fill="${far}" d="${HILL_LINES.far}"/><path fill="${middle}" d="${HILL_LINES.middle}"/>`,
    `<path fill="${near}" d="${HILL_LINES.near}"/></g></svg>`,
  ].join("");
}
