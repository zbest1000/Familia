import { t } from "@familia/copy";

/** Words that say nothing about which field it is. */
const SMALL = new Set(["a", "an", "the", "of", "your", "you", "it", "is", "in"]);
const wordsOf = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !SMALL.has(word));

/**
 * What is wrong, for a place away from the field, such as above the button that saves. It names the
 * field, if the message doesn't do that itself: "Year: Write four digits." and not "Kind of visit:
 * Choose a kind of visit."
 */
export function whichField(field: string, problem: string): string {
  const said = new Set(wordsOf(problem));
  if (wordsOf(field).every((word) => said.has(word))) return problem;
  // A question ends by itself.
  const isWhole = /[?!.]$/.test(field.trim());
  return t("en", isWhole ? "phone.ui.fixQuestion" : "phone.records.fix", { field, problem });
}
