// The letters of the phone app: Mona Sans, as on the website.

/**
 * One name for each weight, which is the PostScript name inside the file. Never write a
 * `fontWeight` beside it: Android would draw a false bold over letters that are bold already.
 */
export const FONTS = {
  regular: "MonaSans-Regular",
  medium: "MonaSans-Medium",
  semibold: "MonaSans-SemiBold",
} as const;

/**
 * Sizes and weights by what a text is for. The numbers are sp: they grow with the phone's setting.
 *
 * None has digits of equal width. Mona Sans draws those as in code, with a line through the zero
 * and a foot below the 1. Only a table, where whole numbers are compared below each other, asks
 * for them itself: `fontVariant: ["tabular-nums"]`.
 */
export const LETTERS = {
  /** The greeting on Home, and the title of signing in. */
  display: { fontFamily: FONTS.medium, fontSize: 30, lineHeight: 37 },
  /** The title of a page. */
  h1: { fontFamily: FONTS.medium, fontSize: 27, lineHeight: 34 },
  /** A part of a page. */
  h2: { fontFamily: FONTS.medium, fontSize: 20, lineHeight: 27 },
  /** A name in a card, or a question in a form. */
  h3: { fontFamily: FONTS.semibold, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: FONTS.regular, fontSize: 16, lineHeight: 24 },
  /** Notes and hints. */
  bodySmall: { fontFamily: FONTS.regular, fontSize: 14, lineHeight: 21 },
  /** Tags, tabs and the numbers beside a chart. */
  label: { fontFamily: FONTS.medium, fontSize: 13, lineHeight: 18 },
  /** Sources. */
  legal: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 19 },
  /** The newest value of something. */
  number: { fontFamily: FONTS.medium, fontSize: 36, lineHeight: 42 },
  /** A value in a column, or a time. */
  value: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 24 },
} as const;

export type Variant = keyof typeof LETTERS;

/** The file for a weight that a style asks for. */
export function fontOfWeight(weight: string | number): string {
  if (weight === "normal") return FONTS.regular;
  if (weight === "bold") return FONTS.semibold;
  const number = Number(weight);
  // One of the names of iPhones, such as "semibold".
  if (Number.isNaN(number)) return weight === "medium" ? FONTS.medium : FONTS.semibold;
  if (number < 500) return FONTS.regular;
  return number < 600 ? FONTS.medium : FONTS.semibold;
}

/** One step bolder, for an iPhone with "Bold Text" on, which does not reach letters of our own. */
export const bolder = (font: string | undefined): string =>
  font === FONTS.regular ? FONTS.medium : FONTS.semibold;
