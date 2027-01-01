// Draws the widgets of Android, from what the app keeps on the phone and nothing else. It never asks
// the API, and never looks who is signed in: Android also starts it without the app being opened.

import { Glance, readGlanceFile } from "@familia/domain";
import { getWidgetInfo, requestWidgetUpdate, type WidgetInfo } from "react-native-android-widget";

import { drawAgainAt } from "../../modules/glance";
import { forWidgets } from "../lib/glance/file";
import { oneByOne } from "../lib/in-parts";

import { CheckIn, checkInWords, inSky } from "./CheckIn";
import { doseWords, type Found } from "./dose";
import { cardWords, EmergencyCard } from "./EmergencyCard";
import { here, type Here } from "./here";
import { nextChange } from "./next-change";
import { NextDose } from "./NextDose";

import type { Room, Theme } from "./look";
import type { WidgetSwitch } from "../lib/glance/switches";
import type { ReactElement } from "react";

/** As in plugins/with-glance.js. */
export const NAMES = ["NextDose", "CheckIn", "EmergencyCard"] as const;

/**
 * The phone makes one picture after the other, in this order. The sky takes it the longest, so what
 * is quickly done doesn't wait for it.
 */
const IN_ORDER: readonly { name: (typeof NAMES)[number]; shows: WidgetSwitch }[] = [
  { name: "NextDose", shows: "nextDose" },
  { name: "EmergencyCard", shows: "allergies" },
  { name: "CheckIn", shows: "checkIn" },
];

/** What can't be read is never guessed: then it is as if nothing was turned on. */
async function find(): Promise<Found> {
  try {
    const text = await forWidgets.read();
    return text === null ? "nothing" : (readGlanceFile(Glance, text) ?? "broken");
  } catch {
    return "broken";
  }
}

const roomOf = ({ width, height, screenInfo }: WidgetInfo): Room => ({
  ...{ width, height },
  fontScale: screenInfo.fontScale,
});

/**
 * One widget, for a phone with a light look and for one with a dark one. Without `dark` it is the same
 * on both, and the library makes only one picture, which the home screen has sooner.
 */
export function pictureOf(info: WidgetInfo, found: Found, at: Here) {
  const room = roomOf(info);
  const both = (draw: (theme: Theme) => ReactElement) => ({
    light: draw("light"),
    dark: draw("dark"),
  });
  if (info.widgetName === "CheckIn") {
    const says = checkInWords(found, at);
    const light = inSky(says, room);
    if (light) return { light, dark: null };
    return both((theme) => <CheckIn {...{ room, theme }} />);
  }
  if (info.widgetName === "EmergencyCard") {
    const says = cardWords(found, at.now);
    // As the card itself: white on every phone.
    return { light: <EmergencyCard {...{ says, room }} />, dark: null };
  }
  const says = doseWords(found, at);
  return both((theme) => <NextDose {...{ says, room, theme }} />);
}

/** One after the other, or a slow drawing could bring back what was wiped meanwhile. */
const inTurn = oneByOne();

const glanceIn = (found: Found) => (typeof found === "string" ? null : found);

/** Without a widget on the home screen, nothing has to be drawn later. */
async function setAlarm(found: Found, { now, zone }: Here, isThere: boolean): Promise<void> {
  await drawAgainAt(isThere ? nextChange(glanceIn(found), now, zone) : null);
}

/**
 * All that are on the home screen. Fails if the phone can't say which there are.
 *
 * If one can't be drawn, nobody hears of it: the library doesn't wait for its drawings, and only logs
 * what goes wrong in them. It then still shows the old one. So don't take this for a proof that
 * something is gone, and call it again at the next occasion, as lib/glance/keep.ts does.
 *
 * `first`: what was shown and has to go. Those widgets don't wait for the others.
 */
export const drawWidgets = (first: ReadonlySet<WidgetSwitch> = new Set()): Promise<void> =>
  inTurn(async () => {
    const found = await find();
    const at = here();
    let isThere = false;
    const done = await Promise.allSettled(
      [
        ...IN_ORDER.filter(({ shows }) => first.has(shows)),
        ...IN_ORDER.filter(({ shows }) => !first.has(shows)),
      ].map(({ name }) =>
        requestWidgetUpdate({
          widgetName: name,
          renderWidget: (info) => {
            isThere = true;
            return pictureOf(info, found, at);
          },
        }),
      ),
    );
    await setAlarm(found, at, isThere);
    if (done.some(({ status }) => status === "rejected")) throw new Error("a widget is not drawn");
  });

/** When Android asks for one: a new one, another size, the time of `drawAgainAt`, or every half hour. */
export const drawOne = (
  info: WidgetInfo,
  render: (picture: ReturnType<typeof pictureOf>) => void,
): Promise<void> =>
  inTurn(async () => {
    const found = await find();
    const at = here();
    render(pictureOf(info, found, at));
    await setAlarm(found, at, true);
  });

/** One was taken from the home screen. */
export const wasRemoved = (): Promise<void> =>
  inTurn(async () => {
    const left = await Promise.all(NAMES.map((name) => getWidgetInfo(name)));
    if (left.flat().length === 0) await drawAgainAt(null);
  });
