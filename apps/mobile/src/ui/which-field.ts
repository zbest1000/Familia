import { t } from "@familia/copy";

/** Words that say nothing about which field it is. */
const SMALL = new Set(["a", "an", "the", "of", "your", "you", "it", "is", "in"]);

/** A letter or a digit. Scripts without capitals (above U+2E7F) count as letters too. */
const inWord = (sign: string) =>
  sign.toLowerCase() !== sign.toUpperCase() ||
  (sign >= "0" && sign <= "9") ||
  (sign.codePointAt(0) ?? 0) > 0x2e7f;

/** The words of a text, read sign by sign: no pattern runs over what a person wrote. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  let word = "";
  for (const sign of text.toLowerCase()) {
    if (inWord(sign)) word += sign;
    else {
      if (word) words.push(word);
      word = "";
    }
  }
  if (word) words.push(word);
  return words.filter((one) => !SMALL.has(one));
}

/**
 * What is wrong, for a place away from the field, such as above the button that saves. It names the
 * field, if the message doesn't do that itself: "Year: Write four digits." and not "Kind of visit:
 * Choose a kind of visit."
 */
export function whichField(field: string, problem: string): string {
  const said = new Set(wordsOf(problem));
  if (wordsOf(field).every((word) => said.has(word))) return problem;
  // A question ends by itself.
  const isWhole = ["?", "!", "."].some((end) => field.trim().endsWith(end));
  return t("en", isWhole ? "phone.ui.fixQuestion" : "phone.records.fix", { field, problem });
}
