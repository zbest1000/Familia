// The font of the doctor packet, and what it can show. The fonts that every PDF reader
// has know only the letters of Western Europe, and print others as wrong ones: a name or
// a "≤" would reach the doctor as nonsense.
//
// DejaVu Sans has Latin, Greek and Cyrillic letters and the usual medical signs. Its
// licence file is in the package, so in the container image too. A font for Chinese,
// Japanese and Korean alone would add more than 10 MB to the image, and Arabic or Hindi
// also need more than letters: their shapes and direction. So other text is refused, with
// the place where it is, instead of leaving out something a doctor may need to know.

import { t } from "@familia/copy";
import * as fontkit from "fontkit";

import type { UnprintablePlace } from "@familia/domain";

export const REGULAR = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf");
export const BOLD = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf");

const FONTS = [REGULAR, BOLD].map((path) => fontkit.openSync(path) as fontkit.Font);

/**
 * The scripts that come out right letter by letter, from left to right. The font has
 * some letters of others too, such as Arabic, which would be in the wrong order.
 */
const SCRIPTS =
  /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Common}\p{Script=Inherited}]$/u;

/** One picture, however many characters it is made of. */
const EMOJI =
  /(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*)/gu;

/** What becomes of the end of a line: it is kept, marked, or only a space. */
type LineEnds = "kept" | "marked" | "space";
/** Fields with several lines in their form. All others have one line in the packet. */
const HAS_LINES = new Set(["notes"]);
const lineEndsOf = (field: string): LineEnds => (HAS_LINES.has(field) ? "kept" : "marked");

/** After one of these, a new line needs no semicolon. */
const SIGNS = new Set([".", ",", ":", ";", "!", "?"]);

/**
 * "Take 1" above "2 weeks" must not become "Take 1 2 weeks". So where there is only one line,
 * a semicolon says that another one began, unless there is such a sign already.
 */
function inLines(text: string, ends: LineEnds): string {
  const lines = text
    .split(/\r\n|[\n\r\v\f\u0085\u2028\u2029]/)
    .map((line) => line.replace(/[\p{White_Space}\p{Cc}]+/gu, " ").trim());
  if (ends === "kept") {
    return lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\n+|\n+$/g, "");
  }
  return lines.filter(Boolean).reduce((all, line) => {
    if (all === "") return line;
    return all + (ends === "space" || SIGNS.has(all.slice(-1)) ? " " : "; ") + line;
  }, "");
}

/** The text as the packet can show it, and whether it can show all of it. */
export function toPrintable(
  value: string | null | undefined,
  ends: LineEnds = "space",
): { text: string; whole: boolean } {
  const text = (value ?? "")
    .normalize("NFC")
    // As a word, because it can matter and must not vanish.
    .replace(EMOJI, (emoji) =>
      [...withoutInvisible(emoji)].every(canShow) ? emoji : ` ${t("en", "pdf.emoji")} `,
    );
  const shown = inLines(withoutInvisible(text), ends);
  return { text: shown, whole: [...new Set(shown)].every((one) => one === "\n" || canShow(one)) };
}

/** They have no shape of their own, such as a soft hyphen or a mark for direction. */
const withoutInvisible = (text: string) => text.replace(/\p{Default_Ignorable_Code_Point}/gu, "");

function canShow(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return SCRIPTS.test(character) && FONTS.every((font) => font.hasGlyphForCodePoint(code));
}

/** No form has these, so asking the person to write them differently would be a dead end. */
const NOT_IN_A_FORM = new Set(["genericName", "code", "codeSystem", "bloodType"]);

/**
 * Makes text printable, and collects where that isn't possible, so that the person hears of
 * all places at once. Never keep or log what is written there.
 */
export class Printer {
  readonly places: UnprintablePlace[] = [];

  /** For one record, or whatever else `where` is. */
  at(where: Omit<UnprintablePlace, "field">): Say {
    return (value, field) => {
      const { text, whole } = toPrintable(value, lineEndsOf(field));
      if (!whole && NOT_IN_A_FORM.has(field)) return t("en", "pdf.cannotShow");
      const isKnown = this.places.some(
        (place) => place.kind === where.kind && place.id === where.id && place.field === field,
      );
      if (!whole && !isKnown) this.places.push({ ...where, field });
      return text;
    };
  }
}

/** Text that somebody typed or sent, and the name of its field, as something to show. */
export type Say = (value: string | null | undefined, field: string) => string;

/** For the person's own screen, which can show every letter. */
export const asWritten: Say = (value, field) => inLines(value ?? "", lineEndsOf(field));
