// How much room words need. Android draws a widget as a picture, without telling us whether the
// words fit. So this reckons it beforehand, a little too large rather than too small: a time or the
// name of an allergy must never be cut.

import { LETTERS } from "@familia/ui-mobile";

/**
 * From the space to "~": how wide each letter is, in hundredths of the size. The widest of the three
 * weights of Mona Sans. A test compares them with the files.
 */
export const WIDTHS = [
  23, 27, 42, 67, 67, 86, 79, 21, 36, 36, 31, 60, 22, 41, 21, 43, 62, 41, 57, 59, 64, 60, 63, 58,
  61, 63, 21, 22, 60, 60, 60, 55, 93, 73, 71, 78, 75, 64, 62, 82, 79, 29, 42, 71, 57, 91, 78, 81,
  67, 84, 72, 66, 63, 74, 74, 101, 75, 71, 64, 38, 41, 38, 60, 47, 27, 63, 63, 58, 63, 57, 35, 61,
  62, 26, 26, 60, 26, 97, 62, 60, 63, 63, 40, 53, 39, 62, 56, 78, 60, 56, 52, 41, 29, 41, 60,
];
/** Of any other letter, which another font may draw. */
const OTHER = 110;
/** What a phone may round up. */
const SPARE = 1.04;

export type Letters = keyof typeof LETTERS;

const widthOfOne = (letter: string): number => {
  const code = letter.codePointAt(0) ?? 0;
  if (code === 0xa0) return WIDTHS[0];
  return WIDTHS.at(code - 32) !== undefined && code >= 32 && code < 127
    ? (WIDTHS.at(code - 32) as number)
    : OTHER;
};

/** In dp, on one line. */
export const widthOf = (words: string, letters: Letters, scale: number): number => {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { fontSize } = LETTERS[letters];
  const sum = [...words].reduce((all, letter) => all + widthOfOne(letter), 0);
  return (sum / 100) * fontSize * scale * SPARE;
};

/** How many lines the words take. Null if one word alone is too wide: then it would be cut in two. */
export function linesOf(
  words: string,
  letters: Letters,
  scale: number,
  width: number,
): number | null {
  let lines = 1;
  let line = "";
  for (const word of words.split(" ")) {
    if (widthOf(word, letters, scale) > width) return null;
    const longer = line === "" ? word : `${line} ${word}`;
    if (widthOf(longer, letters, scale) <= width) line = longer;
    else {
      lines++;
      line = word;
    }
  }
  return lines;
}

/** The part of the size that Mona Sans takes above and below the line. The last line has all of it. */
const WHOLE_LINE = 1.41;

/** In dp. Infinite if a word would be cut in two. */
export function heightOf(words: string, letters: Letters, scale: number, width: number): number {
  const lines = linesOf(words, letters, scale, width);
  if (lines === null) return Infinity;
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { fontSize, lineHeight } = LETTERS[letters];
  return Math.ceil(((lines - 1) * lineHeight + WHOLE_LINE * fontSize) * scale);
}

/** The first that isn't null, from `most` down to `least`: how large the letters can be. */
export function largest<T>(
  most: number,
  least: number,
  make: (scale: number) => T | null,
): T | null {
  for (let scale = most; scale >= least; scale *= 0.96) {
    const made = make(scale);
    if (made !== null) return made;
  }
  return null;
}
