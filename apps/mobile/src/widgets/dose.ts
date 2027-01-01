// What the widget of the next dose says, in words. How it looks is in NextDose.tsx. A picture can
// stay on a phone for longer than it should, so each time has the name of its day beside it, and
// nothing here says "today" or "tomorrow" of a time.

import { t } from "@familia/copy";
import {
  dayOfDose,
  doseTimeAt,
  isUpToDate,
  shownDose,
  type Glance,
  type GlanceTime,
} from "@familia/domain";

import { keepTime } from "../lib/one-line";
import { clockInWords } from "../screens/daily/words";

import type { Here } from "./here";

/** What there is to draw from. "broken": something is there that this version can't read. */
export type Found = Glance | "nothing" | "broken";

/** One time in the line of the day, or several that have no place of their own. */
export type OnLine = {
  time: string;
  words: string | null;
  isMarked: boolean;
  is: "past" | "now" | "next";
};
export type DayLine = {
  day: string;
  marked: string;
  times: OnLine[];
  /** "Tuesday, 8:00 AM", once nothing of the day is ahead. */
  after: string | null;
  said: string;
};

export type DoseWords =
  | { is: "words"; label: string; words: string; said: string }
  | {
      is: "time";
      isNow: boolean;
      label: string;
      day: string;
      time: string;
      /** Below the time. Null if there is nothing to say there. */
      note: string | null;
      /** The same without the day, for where the day stands above the time. Null if it is no use. */
      shortNote: string | null;
      said: string;
      line: DayLine | null;
    };

/** "Monday", of a time or a day such as "2027-01-04". */
export const weekdayOf = (locale: string, at: string): string =>
  new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${dayOfDose(at)}T00:00:00.000Z`),
  );

const timeIn = (locale: string, at: string) => keepTime(clockInWords(locale, at));

const dosesIn = (count: number) =>
  count === 1 ? t("en", "widget.dose.one") : t("en", "widget.dose.many", { count });

const sentence = (words: string, said: string): DoseWords => ({
  is: "words",
  label: t("en", "phone.ui.today"),
  words,
  said,
});

export function doseWords(found: Found, { now, zone, locale }: Here): DoseWords {
  if (found === "nothing") {
    const words = t("en", "widget.start");
    return sentence(words, words);
  }
  if (found === "broken" || !found.nextDose) {
    return sentence(t("en", "widget.dose.private"), t("en", "widget.said.private"));
  }
  if (!isUpToDate(found, now, zone)) {
    return sentence(t("en", "widget.old"), t("en", "widget.said.old"));
  }
  const { hasTimes, times } = found.nextDose;
  if (!hasTimes) return sentence(t("en", "doses.noTimes"), t("en", "doses.noTimes"));

  const clock = doseTimeAt(now, zone);
  const today = weekdayOf(locale, clock);
  const { is, time: shown, still, today: sum } = shownDose(times, clock);
  const marked = t("en", "phone.home.marked", { count: sum.marked, all: sum.all });
  const allSaid = t("en", "widget.said.on.all", { day: today, count: sum.marked, all: sum.all });
  if (!shown) {
    // Nothing is ahead. If there was something today, "No dose times" would be wrong.
    if (sum.all > 0) return { is: "words", label: today, words: marked, said: allSaid };
    const words = t("en", "widget.day.noTimes", { day: today });
    return { is: "words", label: t("en", "widget.dose"), words, said: words };
  }

  const day = weekdayOf(locale, shown.at);
  const time = timeIn(locale, shown.at);
  const doses = dosesIn(shown.open || shown.all);
  const isNow = is === "now";
  const next = isNow
    ? t("en", "widget.said.on.now", { day, time, count: shown.open })
    : t("en", "widget.said.on.next", { day, time, doses });
  const left =
    !isNow && still > 0 ? t("en", "widget.said.on.still", { day: today, count: still }) : null;

  const note = (): string | null => {
    if (isNow) return on(day, t("en", "phone.home.time.toMark", { count: shown.open }));
    // Below a time of the same day, "1 still to mark" would read as one at that time.
    if (still > 0 && is === "next") return on(day, t("en", "widget.day.earlier", { count: still }));
    if (still > 0) return on(today, t("en", "widget.dose.still", { count: still }));
    // Not "Nothing left today" beside the next day: who knows on which day it is read.
    return is === "next" ? on(day, doses) : null;
  };
  // What is still open must not go only because the name of the day has no room beside it.
  const shortNote =
    is === "next" && still > 0 ? t("en", "widget.day.earlier", { count: still }) : null;
  const ofToday = times.filter(({ at }) => dayOfDose(at) === dayOfDose(clock));
  // Just after midnight, now can be a time of the day before.
  const isOfToday = dayOfDose(shown.at) === dayOfDose(clock);
  const hasLine = ofToday.length > 0 && (isOfToday || is === "tomorrow");
  return {
    is: "time",
    isNow,
    label: isNow ? t("en", "phone.ui.now") : is === "next" ? t("en", "widget.dose") : day,
    day,
    time,
    note: note(),
    shortNote,
    said: inSentences(next, left),
    line: hasLine
      ? lineOf(ofToday, {
          ...{ clock, locale, day: today, marked, allSaid },
          nowAt: isNow ? shown.at : null,
          after: is === "tomorrow" ? { words: on(day, time), said: next } : null,
        })
      : null,
  };
}

const on = (day: string, words: string) => t("en", "widget.day", { day, words });
const inSentences = (...all: (string | null)[]) => all.filter((one) => one !== null).join(" ");

/** All times of the day, from the first to the last. */
function lineOf(
  all: readonly GlanceTime[],
  about: {
    clock: string;
    locale: string;
    day: string;
    marked: string;
    allSaid: string;
    nowAt: string | null;
    after: { words: string; said: string } | null;
  },
): DayLine {
  const { clock, locale, day, marked, allSaid, nowAt, after } = about;
  const times = [...all]
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .map(({ at, all, open }): OnLine => {
      const is = at === nowAt ? "now" : at <= clock ? "past" : "next";
      const isMarked = open === 0;
      const words = isMarked
        ? t("en", "phone.home.time.marked", { count: all })
        : is === "next"
          ? dosesIn(open)
          : t("en", "phone.home.time.toMark", { count: open });
      return { time: timeIn(locale, at), words, isMarked, is };
    });
  const sun = times.findIndex(({ is }) => is !== "past");
  const said = times.flatMap(({ time, words }, at) => [
    at === sun ? t("en", "widget.said.isNow") : null,
    t("en", "widget.said.time", { time, words: words ?? "" }),
  ]);
  return {
    ...{ day, marked, times },
    after: after?.words ?? null,
    said: inSentences(allSaid, ...said, after?.said ?? null),
  };
}

/**
 * The times that have a place in the line, if there are at most `most` places, from 3 on. The first
 * ones that are over become one, and so do the last ones if there are still too many.
 */
export function placesIn(times: readonly OnLine[], most: number): OnLine[] {
  if (times.length <= most) return [...times];
  const first = times.findIndex(({ is }) => is !== "past");
  const over = first < 0 ? times.length : first;
  const early = over < 2 ? 0 : Math.min(over, times.length - (most - 1));
  const rest = times.slice(early);
  const isRoom = rest.length <= most - (early > 0 ? 1 : 0);
  const shown = isRoom ? rest : rest.slice(0, most - 1 - (early > 0 ? 1 : 0));
  const late = rest.slice(shown.length);
  const oneOf = (some: readonly OnLine[], is: OnLine["is"], time: string): OnLine[] =>
    some.length > 0
      ? [{ time, words: null, isMarked: some.every(({ isMarked }) => isMarked), is }]
      : [];
  return [
    ...oneOf(times.slice(0, early), "past", t("en", "phone.home.earlier", { count: early })),
    ...shown,
    ...oneOf(late, "next", t("en", "widget.day.later", { count: late.length })),
  ];
}
