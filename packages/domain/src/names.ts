// How a name can stand inside a sentence, on the website and on the phone.

import { withoutHiddenCharacters } from "./limits.js";

/** For a browser from before 2023, which doesn't know the rule in limits.ts. */
const TURNING = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** Letters that are written from right to left. */
const RIGHT_TO_LEFT =
  /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE\u{10800}-\u{10FFF}\u{1E800}-\u{1EFFF}]/u;

/** Text from before the rule on hidden characters, without those that could turn it around. */
export function cleanText(text: string): string {
  try {
    return withoutHiddenCharacters(text);
  } catch {
    return text.replace(TURNING, "");
  }
}

/**
 * A name as it can stand inside a sentence: without the marks that a name from before could
 * have, and kept apart if it is written from the right, as <bdi> does. These are characters
 * and not an element, because names are also in labels, in lists to choose from and in texts.
 */
export function shownName(name: string): string {
  const text = cleanText(name);
  return RIGHT_TO_LEFT.test(text) ? `\u2068${text}\u2069` : text;
}
