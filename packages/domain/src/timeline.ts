// The order, the groups and the search of the timeline. It knows no kind of record, so that a
// new kind needs nothing here.

export type OnTimeline = {
  /** One for each row, and the same each time. Of two rows of one record, the later one is greater. */
  key: string;
  /** When it was: "2019", "2019-03", "2019-03-04" or "2019-03-04T10:30". Empty: not known. */
  at: string;
  /** When it was saved, to order what has the same date. */
  addedAt: string;
};

export type TimelineMonth<T> = {
  /** "03". Empty: only the year is known. */
  month: string;
  items: T[];
};
export type TimelineYear<T> = {
  /** "2019". Empty: no date is known. */
  year: string;
  months: TimelineMonth<T>[];
};

const down = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

/**
 * The newest first. What is known less exactly comes after the rest of its month or year, and
 * what has no date comes last.
 */
export const newestFirst = <T extends OnTimeline>(items: readonly T[]): T[] =>
  [...items].sort((a, b) => down(a.at, b.at) || down(a.addedAt, b.addedAt) || down(a.key, b.key));

/** In years, and in the months of each. */
export function byYearAndMonth<T extends OnTimeline>(items: readonly T[]): TimelineYear<T>[] {
  const years: TimelineYear<T>[] = [];
  for (const item of newestFirst(items)) {
    const [year, month] = [item.at.slice(0, 4), item.at.slice(5, 7)];
    if (years.at(-1)?.year !== year) years.push({ year, months: [] });
    const months = years.at(-1)?.months ?? [];
    if (months.at(-1)?.month !== month) months.push({ month, items: [] });
    months.at(-1)?.items.push(item);
  }
  return years;
}

/** Without capitals, accents and signs that nobody can see, which people leave out in a search. */
const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\p{M}\p{Cf}]/gu, "")
    .toLowerCase();

/** The words of a search. None if there is nothing to look for. */
export const wordsOf = (search: string): string[] =>
  plain(search)
    .split(/[\s,;]+/)
    .filter(Boolean);

/**
 * Whether every word is in what a row shows, or else in its details. Null if not. Otherwise the
 * labels of the details with a word that the row doesn't show, so that it can say why it is there.
 */
export function findWords(
  words: readonly string[],
  shown: readonly string[],
  details: readonly { label: string; text: string }[],
): string[] | null {
  const seen = shown.map(plain);
  const hidden = words.filter((word) => !seen.some((text) => text.includes(word)));
  if (hidden.length === 0) return [];
  const parts = details.map(({ label, text }) => ({ label, text: plain(text) }));
  if (!hidden.every((word) => parts.some(({ text }) => text.includes(word)))) return null;
  return parts
    .filter(({ text }) => hidden.some((word) => text.includes(word)))
    .map(({ label }) => label);
}
