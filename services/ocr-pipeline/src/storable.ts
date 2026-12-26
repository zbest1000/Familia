// Postgres refuses two things in jsonb that a JavaScript string can hold: U+0000, and
// one half of a character that takes two, such as an emoji.

import { DOCUMENT_TEXT_LIMIT } from "@familia/domain";

/** The API tells people when a document had more. */
export const MAX_TEXT = DOCUMENT_TEXT_LIMIT;

const storableText = (text: string): string =>
  text.replaceAll("\0", "").replace(/\p{Surrogate}/gu, "\uFFFD");

/** A copy with every text in it cleaned, however deep. */
export function storable<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (_key, part: unknown) =>
    typeof part === "string" ? storableText(part) : part,
  ) as T;
}
