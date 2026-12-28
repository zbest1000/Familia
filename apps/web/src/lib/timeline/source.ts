// How a kind of record gets onto the timeline. The kinds themselves are in sources.ts.

import { t } from "@familia/copy";
import { isSensitive, type OnTimeline } from "@familia/domain";

import type { useDates } from "@/lib/dates";
import type { Kind } from "@/lib/record-looks";
import type { CopyKey } from "@familia/copy";
import type { Route } from "next";

type Dates = ReturnType<typeof useDates>;

/** What every record has that can be on the timeline. */
type Saved = { id: string; createdAt: string; sensitivity: string };

/** A date of a record. */
export type When = {
  /** As far as it is known: "2019", "2019-03", "2019-03-04" or "2019-03-04T10:30". */
  at: string;
  /** The same for people, with what it is the date of: "Start: March 2019". */
  words: string;
};

export type Shown = {
  name: string;
  /** Each makes a row of its own. With none, there is one row, where the date is not known. */
  when: When[];
  /** The most useful of the rest, in a few words. */
  more: string[];
  /** What to know before relying on it. */
  marks: string[];
  /** What only its own page shows. The search looks at it too, and names the `label`. */
  details: { label: string; text: string }[];
};

export type Source<T extends Saved> = {
  /** Its icon and color: see lib/record-looks. */
  kind: Kind;
  /** All of them, and one of them. */
  title: CopyKey;
  one: CopyKey;
  /** What stands in place of the name of a sensitive one. */
  sensitive: CopyKey;
  list: () => Promise<T[]>;
  hrefOf: (id: string) => Route;
  /** Never asked about a sensitive one. */
  show: (record: T, dates: Dates) => Shown;
};

/** One row. */
export type TimelineItem = OnTimeline &
  Omit<Shown, "when"> & {
    kind: Kind;
    one: string;
    href: Route;
    when: string | null;
    /** It is sensitive, and the row has nothing of it. */
    isHidden: boolean;
  };

export type TimelineKind = {
  kind: Kind;
  title: CopyKey;
  load: (dates: Dates) => Promise<TimelineItem[]>;
};

const two = (number: number) => String(number).padStart(2, "0");

/** A moment as the clock shows it where the browser is: the day that `useDates` puts in words. */
export function momentHere(time: string): string {
  const d = new Date(time);
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `${day}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * Of a sensitive record, a row has nothing that the record says, not even that it has a date:
 * only its kind, on the day it was added, as the lists show it. That is decided here, for every
 * kind, and one that doesn't say how sensitive it is counts as sensitive.
 */
export const source = <T extends Saved>(one: Source<T>): TimelineKind => ({
  kind: one.kind,
  title: one.title,
  load: async (dates) =>
    (await one.list()).flatMap((record): TimelineItem[] => {
      const { id, createdAt } = record;
      const shared = {
        kind: one.kind,
        one: t("en", one.one),
        href: one.hrefOf(id),
        addedAt: createdAt,
      };
      if (isSensitive(record)) {
        return [
          {
            ...shared,
            ...{ key: `${one.kind}:${id}:0`, at: momentHere(createdAt) },
            name: t("en", one.sensitive),
            when: t("en", "records.addedOn", { date: dates.day(createdAt) }),
            ...{ more: [], marks: [], details: [], isHidden: true },
          },
        ];
      }
      const { when, ...rest } = one.show(record, dates);
      const rows = when.length > 0 ? when : [{ at: "", words: null }];
      return rows.map(({ at, words }, i) => ({
        ...shared,
        ...rest,
        ...{ key: `${one.kind}:${id}:${i}`, at, when: words, isHidden: false },
      }));
    }),
});
