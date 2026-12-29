import { t } from "@familia/copy";
import { problemOfParts, type DateParts } from "@familia/domain";

/** What to say of a text that is too long for the API, or null. */
export function whyWrongText(label: string, text: string, limit: number): string | null {
  const { length } = text.trim();
  // Without "(optional)".
  const name = label.replace(/ \(.*\)$/, "");
  return length > limit ? t("en", "form.tooLong", { label: name, limit, length }) : null;
}

/** A date that is given must be a whole one, but it can be left out. */
export function whyNotWhole(parts: DateParts, needed: string): string | null {
  const problem = problemOfParts(parts);
  if (problem) return t("en", problem.message);
  return parts.year && !parts.day ? needed : null;
}
