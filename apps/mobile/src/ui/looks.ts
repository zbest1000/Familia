// The looks that several parts of the screens share. A screen never writes a hex color, a size of
// letters or a weight itself: it takes them from here, or from `Text`.

import { ink, radius, space, touch } from "@familia/tokens";
import { FONTS, LETTERS } from "@familia/ui-mobile";
import { Platform, StyleSheet } from "react-native";

/** Colors by what they are for. A dark mode would only change these. */
export const colors = {
  /** Every page, card and row. */
  page: "#FFFFFF",
  /** Folded groups, a quiet block, and a pressed row. */
  soft: ink[50],
  text: ink[900],
  /** Notes, labels, hints. */
  textSoft: ink[600],
  /** Closing lines, and the numbers beside a chart. */
  textFaint: ink[500],
  /** Edges of cards and lines between rows. Only decoration: it can hardly be seen. */
  hairline: ink[200],
  /** Edges of what can be filled in or chosen. */
  edge: "#6F858D",
  /** The main button, with `onAct` on it. */
  act: ink[900],
  actPressed: ink[800],
  onAct: "#FFFFFF",
  /** An answer that they chose, with a tick. */
  chosen: "#D9EAEA",
  chosenEdge: "#17474F",
  /** Now, today and this week. For nothing else, and never without a word: see `Sun`. */
  sun: "#FFD98A",
  sunRing: ink[900],
  /** The emergency call, deleting, and what is wrong in a form. Never a dose or a value. */
  alarm: "#B91C1C",
  alarmPressed: "#991B1B",
  /** A button that can't be pressed. */
  off: ink[200],
  offText: ink[600],
  /** Points at what a row leads to. */
  chevron: ink[400],
  /** Quiet shapes where something will be. */
  waiting: ink[100],
  /** Over the page, below a sheet. */
  veil: "rgba(15,42,51,0.45)",
  /** Behind a white sign on the sky. */
  overPicture: "rgba(15,42,51,0.55)",
} as const;

/** The word is always there. The color only helps. */
export const tagColors = {
  /** Taken, done, saved. */
  done: { ground: "#DFF2E8", text: "#1F6B4B" },
  /** Due, overdue, refill soon. */
  soon: { ground: "#FCEBD6", text: "#8F4E0B" },
  /** How severe an allergy is, and nothing else. */
  severe: { ground: "#FBE6E4", text: "#A03A4A" },
  /** Skipped, planned, ended, and everything else. */
  quiet: { ground: ink[100], text: ink[700] },
} as const;

/** Corners say what something is. */
export const corners = {
  /** To press, and it does something. */
  pill: radius.full,
  /** To answer or to type in, and the tiles of icons. */
  answer: radius.lg,
  /** A card, or a group of rows. */
  card: radius.xl,
  /** The lower edge of the sky, and the top of a sheet. */
  sheet: 24,
} as const;

/** The least that can be pressed, in each direction. */
export const MIN_TARGET = touch.minMobile;
/** Only for the days of the calendar and the numbers of a scale. */
export const SMALL_TARGET = 44;

/** The widest that a page gets, as on a tablet. */
export const MOST_WIDE = 640;
/** The widest that a button gets. */
export const MOST_WIDE_BUTTON = 480;

/** From this size of text on, what stood beside each other stands below each other. */
export const LARGE_TEXT = 1.3;
/** From this size of text on, a long word needs nearly all of a narrow phone. */
export const VERY_LARGE = 1.6;
/** The signs beside words grow with the text, up to this. */
export const LARGEST_SIGN = 1.6;

/** The name that it had before `colors`. */
export const PROBLEM_COLOR = colors.alarm;

/** How the line where they type looks. For what a style can't say. */
export const cursor =
  Platform.OS === "android" ? { cursorColor: colors.text } : { selectionColor: colors.text };

const FIELD_ROOM = { paddingHorizontal: space.s4 - 1, paddingVertical: space.s3 - 1 } as const;

export const looks = StyleSheet.create({
  /** Where something is typed. The color is said, or a phone in dark mode writes in white. */
  field: {
    minHeight: 52,
    ...FIELD_ROOM,
    borderRadius: corners.answer,
    borderWidth: 1,
    borderColor: colors.edge,
    backgroundColor: colors.page,
    color: colors.text,
    fontFamily: FONTS.regular,
    fontSize: LETTERS.body.fontSize,
  },
  // Both have as much less inside as their edge is wider, so that nothing jumps.
  fieldFocus: {
    borderColor: colors.text,
    borderWidth: 2,
    paddingHorizontal: FIELD_ROOM.paddingHorizontal - 1,
    paddingVertical: FIELD_ROOM.paddingVertical - 1,
  },
  fieldWrong: {
    borderColor: colors.alarm,
    borderWidth: 2,
    paddingHorizontal: FIELD_ROOM.paddingHorizontal - 1,
    paddingVertical: FIELD_ROOM.paddingVertical - 1,
  },
  fieldOff: { backgroundColor: colors.soft, borderColor: colors.hairline, color: colors.offText },
  problem: { color: colors.alarm },
  /** On a dark ground. */
  light: { color: colors.onAct },
  /** What floats: the tab bar, a sheet and the insurance card. Around it, if it hides its edges. */
  floats: { boxShadow: "0px 8px 24px rgba(15,42,51,0.12)" },
});

/**
 * The header of an opened page, for one that draws its own. The title in it grows with the text of the
 * phone only up to `largest`: the page says it larger. `height` is below the clock, as in our pictures of
 * the navigator.
 */
export const HEADER = { fontSize: 17, largest: 1.35, height: { ios: 44, android: 56 } } as const;
