// Postgres refuses two things in jsonb that a JavaScript string can hold: U+0000, and
// one half of a character that takes two, such as an emoji.

/** The most text that is kept of one document. */
export const MAX_TEXT = 50_000;

const storableText = (text: string): string =>
  text.replaceAll("\0", "").replace(/\p{Surrogate}/gu, "\uFFFD");

/** A copy with every text in it cleaned, however deep. */
export function storable<T>(value: T): T {
  return JSON.parse(JSON.stringify(value), (_key, part: unknown) =>
    typeof part === "string" ? storableText(part) : part,
  ) as T;
}
