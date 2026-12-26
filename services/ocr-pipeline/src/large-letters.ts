// Tesseract misreads letters that are some hundred pixels high. It leaves out whole
// lines, or finds an extra digit: "LDL: 110" became "LDL: 1710". That happens to a
// close-up photo, and to a PDF page that says that it is metres wide.

/** Letters up to here were read well in every font we tried. */
const TOO_HIGH = 100;

/** What Tesseract reads best. */
const GOOD_HEIGHT = 40;

/** Nothing was found: about an A4 page at 150 dots per inch. */
const ORDINARY_PAGE = 2_000_000;

/**
 * How much smaller the picture has to be to be read again, or null if it was read well.
 * `tsv` is Tesseract's table of what it found, `pixels` the size of the picture.
 */
export function readAgainAt(tsv: string, pixels: number): number | null {
  const heights = tsv
    .split("\n")
    .map((row) => row.split("\t"))
    // The last column is the word. One sign alone, such as a dash, says little.
    .filter((columns) => /[\p{L}\p{N}]{2}/u.test(columns[11] ?? ""))
    .map((columns) => Number(columns[9]))
    .sort((a, b) => a - b);

  if (heights.length === 0) {
    return pixels > ORDINARY_PAGE ? Math.sqrt(ORDINARY_PAGE / pixels) : null;
  }
  // The small words decide: a large heading must not cost the small print below it.
  const small = heights[Math.floor(heights.length / 10)] ?? 0;
  return small > TOO_HIGH ? GOOD_HEIGHT / small : null;
}
