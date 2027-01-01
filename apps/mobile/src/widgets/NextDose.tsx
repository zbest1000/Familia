import { t } from "@familia/copy";
import { FlexWidget, SvgWidget } from "react-native-android-widget";

import { placesIn, type DayLine, type DoseWords, type OnLine } from "./dose";
import { heightOf, largest, widthOf } from "./fit";
import {
  Box,
  EDGE,
  groundOf,
  LARGE_TEXT,
  LEAST,
  pressable,
  SUN,
  Sun,
  WIDE,
  Words,
  type Ground,
  type Room,
  type Theme,
} from "./look";

import type { ReactElement } from "react";

type Time = Extract<DoseWords, { is: "time" }>;

/** The next time, how many, and on which day. Wide enough, it has the whole day. */
export function NextDose({ says, room, theme }: { says: DoseWords; room: Room; theme: Theme }) {
  const colors = groundOf(theme);
  const inside = { width: room.width - 2 * EDGE, height: room.height - 2 * EDGE };
  const line =
    says.is === "time" && says.line && room.width >= WIDE && room.fontScale < LARGE_TEXT
      ? dayLine(says.line, inside, room.fontScale, colors, theme)
      : null;
  return (
    <FlexWidget
      {...pressable(
        "familia://doses",
        line && says.is === "time" && says.line ? says.line.said : says.said,
      )}
      style={{
        ...{ width: "match_parent", height: "match_parent", padding: EDGE },
        backgroundColor: colors.ground,
      }}
    >
      {line ??
        (says.is === "time"
          ? oneTime(says, inside, room.fontScale, colors, theme)
          : inWords(says.label, says.words, inside, room.fontScale, colors))}
    </FlexWidget>
  );
}

type Inside = { width: number; height: number };

/** A sentence, with something above it if there is room. */
function inWords(
  label: string,
  words: string,
  { width, height }: Inside,
  fontScale: number,
  colors: Ground,
) {
  const make = (hasLabel: boolean) => (scale: number) => {
    const high =
      (hasLabel ? heightOf(label, "label", scale, width) : 0) +
      heightOf(words, "body", scale, width);
    return high <= height ? draw(hasLabel, scale) : null;
  };
  const draw = (hasLabel: boolean, scale: number) => (
    <Box width="match_parent" height="match_parent" justifyContent="space-between">
      {hasLabel ? (
        <Words letters="label" scale={scale} color={colors.notes}>
          {label}
        </Words>
      ) : null}
      <Words letters="body" scale={scale} color={colors.words}>
        {words}
      </Words>
    </Box>
  );
  return (
    largest(fontScale, fontScale * 0.8, make(true)) ??
    largest(fontScale, LEAST, make(false)) ??
    draw(false, LEAST)
  );
}

const AM_GAP = 6;

/** The time in large letters, never cut. If "PM" has no room behind it, it stands below. */
function clockOf(time: string, { width, height }: Inside, scale: number, color: Ground["words"]) {
  const [clock = "", period] = time.split("\u00a0");
  const wide = widthOf(clock, "display", scale);
  if (wide > width) return null;
  const clockHigh = heightOf(clock, "display", scale, width);
  const large = (
    <Words letters="display" scale={scale} color={color} isWide={false}>
      {clock}
    </Words>
  );
  if (!period) return clockHigh <= height ? { high: clockHigh, drawn: large } : null;
  const small = (
    <Words letters="value" scale={scale} color={color} isWide={false}>
      {period}
    </Words>
  );
  if (wide + AM_GAP + widthOf(period, "value", scale) <= width) {
    if (clockHigh > height) return null;
    const drawn = (
      <Box flexDirection="row" alignItems="flex-end">
        {large}
        {/* On the same line as the digits: the larger letters have more room below them. */}
        <Box paddingLeft={AM_GAP} paddingBottom={4 * scale}>
          {small}
        </Box>
      </Box>
    );
    return { high: clockHigh, drawn };
  }
  const high = clockHigh + heightOf(period, "value", scale, width);
  const drawn = (
    <Box>
      {large}
      {small}
    </Box>
  );
  return high <= height ? { high, drawn } : null;
}

/**
 * Without room for all of it, the last line goes first. Then the day stands above the time instead of
 * "Next dose" or "Now": the picture may stay for longer than that day. What is still open from
 * earlier stays below the time for as long as it has room there without the day.
 */
function oneTime(
  { isNow, label, day, time, note, shortNote }: Time,
  { width, height }: Inside,
  fontScale: number,
  colors: Ground,
  theme: Theme,
): ReactElement {
  const whole = (scale: number) => {
    const above = heightOf(label, "label", scale, width - (isNow ? SUN + AM_GAP : 0));
    const below = note ? heightOf(note, "bodySmall", scale, width) : 0;
    const clock = clockOf(time, { width, height: height - above - below }, scale, colors.words);
    if (!clock) return null;
    return (
      <Box width="match_parent" height="match_parent" justifyContent="space-between">
        <Box flexDirection="row" alignItems="center">
          {isNow ? <Sun theme={theme} /> : null}
          <Box paddingLeft={isNow ? AM_GAP : 0}>
            <Words
              letters="label"
              scale={scale}
              color={isNow ? colors.words : colors.notes}
              isWide={false}
            >
              {label}
            </Words>
          </Box>
        </Box>
        <Box width="match_parent">
          {clock.drawn}
          {note ? (
            <Words letters="bodySmall" scale={scale} color={colors.notes}>
              {note}
            </Words>
          ) : null}
        </Box>
      </Box>
    );
  };
  const underDay = (scale: number, below: string | null) => {
    const above = heightOf(day, "label", scale, width);
    const under = below ? heightOf(below, "bodySmall", scale, width) : 0;
    const clock = clockOf(time, { width, height: height - above - under }, scale, colors.words);
    if (!clock) return null;
    return (
      <Box width="match_parent" height="match_parent" justifyContent="space-between">
        <Words letters="label" scale={scale} color={colors.notes}>
          {day}
        </Words>
        <Box width="match_parent">
          {clock.drawn}
          {below ? (
            <Words letters="bodySmall" scale={scale} color={colors.notes}>
              {below}
            </Words>
          ) : null}
        </Box>
      </Box>
    );
  };
  return (
    largest(fontScale, fontScale * 0.85, whole) ??
    (shortNote
      ? largest(fontScale, fontScale * 0.85, (scale) => underDay(scale, shortNote))
      : null) ??
    largest(fontScale, 0.4, (scale) => underDay(scale, null)) ??
    // Lower than Android ever makes it.
    inWords(day, t("en", "widget.day", { day, words: time }), { width, height }, fontScale, colors)
  );
}

const NOW = t("en", "phone.ui.now");
const POINT = 14;
/** How wide "Now" with its sun is between two times. */
const BETWEEN = 34;
/** A space between two times. */
const APART = 4;

/** The day from left to right. Null if there is no room for all that it says. */
function dayLine(
  line: DayLine,
  { width, height }: Inside,
  scale: number,
  colors: Ground,
  theme: Theme,
): ReactElement | null {
  const make = (most: number) => {
    const places = placesIn(line.times, most);
    const nowAt = places.findIndex(({ is }) => is !== "past");
    const isBetween = nowAt >= 0 && places.at(nowAt)?.is === "next";
    const each = Math.floor((width - (isBetween ? BETWEEN * scale : 0)) / places.length) - APART;
    const highest = (words: (string | null)[], letters: "label" | "legal") =>
      Math.max(...words.map((one) => (one ? heightOf(one, letters, scale, each) : 0)));
    const now = Math.ceil(heightOf(NOW, "label", scale, width));
    const times = highest(
      places.map(({ time }) => time),
      "label",
    );
    const words = highest(
      places.map((place) => place.words),
      "legal",
    );
    const title = Math.max(
      heightOf(line.day, "value", scale, width),
      heightOf(line.marked, "label", scale, width),
    );
    const titleWide =
      widthOf(line.day, "value", scale) + 2 * APART + widthOf(line.marked, "label", scale);
    const after = line.after ? heightOf(line.after, "bodySmall", scale, width) : 0;
    if (title + now + POINT + times + words + after > height || titleWide > width) return null;

    const column = ({ time, words, isMarked, is }: OnLine, at: number) => (
      <Box key={`time${at}`} width={each + APART}>
        <Box height={now}>
          {is === "now" ? <NowWord scale={scale} color={colors.words} /> : null}
        </Box>
        {is === "now" ? <Sun theme={theme} /> : <Point isFilled={isMarked} color={colors.words} />}
        <Words letters="label" scale={scale} color={colors.words}>
          {time}
        </Words>
        {words ? (
          <Words letters="legal" scale={scale} color={colors.notes}>
            {words}
          </Words>
        ) : null}
      </Box>
    );
    const sun = (
      <Box key="now" width={Math.floor(BETWEEN * scale)}>
        <Box height={now}>
          <NowWord scale={scale} color={colors.words} />
        </Box>
        <Sun theme={theme} />
      </Box>
    );
    return (
      <Box width="match_parent" height="match_parent" justifyContent="space-between">
        <Box
          width="match_parent"
          flexDirection="row"
          justifyContent="space-between"
          alignItems="center"
        >
          <Words letters="value" scale={scale} color={colors.words} isWide={false}>
            {line.day}
          </Words>
          <Words letters="label" scale={scale} color={colors.notes} isWide={false}>
            {line.marked}
          </Words>
        </Box>
        <Box width="match_parent" flexDirection="row">
          {places.flatMap((place, at) =>
            isBetween && at === nowAt ? [sun, column(place, at)] : [column(place, at)],
          )}
        </Box>
        {line.after ? (
          <Words letters="bodySmall" scale={scale} color={colors.words}>
            {line.after}
          </Words>
        ) : null}
      </Box>
    );
  };
  return make(4) ?? make(3);
}

const NowWord = ({ scale, color }: { scale: number; color: Ground["words"] }) => (
  <Words letters="label" scale={scale} color={color} isWide={false}>
    {NOW}
  </Words>
);

/** Filled: all of it is marked. */
const Point = ({ isFilled, color }: { isFilled: boolean; color: Ground["words"] }) => (
  <SvgWidget
    style={{ width: POINT, height: POINT }}
    svg={`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14"><circle cx="7" cy="7" r="4.25" fill="${
      isFilled ? color : "none"
    }" stroke="${color}" stroke-width="1.75"/></svg>`}
  />
);
