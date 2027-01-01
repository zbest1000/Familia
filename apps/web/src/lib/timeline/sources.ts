// Everything that the timeline shows, in the order of its filter. To add a kind, add one
// `source({ … })` to the list at the end. Its icon comes from lib/record-looks, and the page,
// the filter and the search need no change.

import { type CopyKey, t } from "@familia/copy";

import { api } from "@/lib/api";
import { onePage as checkInPage, scoresInWords, symptomInWords } from "@/lib/check-ins/answers";
import { documentPage, kindOf } from "@/lib/documents";
import { dayInWords, editPage as measurementPage, valueInWords } from "@/lib/measurements/words";
import { CALLS } from "@/lib/records/calls";
import { dateInWords, knownOf, visitInWords } from "@/lib/records/dates";
import { RECORD_FIELDS } from "@/lib/records/fields";
import {
  label,
  type RecordKind,
  recordPage,
  type SavedRecord,
  valueOf,
  visitTimeOf,
} from "@/lib/records/kinds";
import { marksOf, marksOfMeasurement } from "@/lib/records/marks";
import { nameOf, rowsOf, summaryOf } from "@/lib/records/show";
import { momentHere, source, type TimelineKind, type When } from "@/lib/timeline/source";

import type { CheckIn, PartialDate } from "@familia/domain";

/** The dates of each kind that are on the timeline, in the order in which they come. */
const DATES: Record<Exclude<RecordKind, "visits">, [field: string, words: CopyKey | null][]> = {
  conditions: [
    ["onset", "timeline.start"],
    ["resolved", "timeline.end"],
  ],
  medications: [
    ["startDate", "timeline.start"],
    ["stopDate", "timeline.end"],
  ],
  allergies: [["firstObserved", "timeline.firstNoticed"]],
  vaccines: [["administeredAt", null]],
  results: [["takenOn", null]],
};

/** A visit is on the timeline once, also a long one. */
function whenOfVisit(record: SavedRecord, locale: string): When[] {
  const start = visitTimeOf(record, "startTime");
  const known = start ?? visitTimeOf(record, "endTime");
  if (!known) return [];
  // As the clock showed it there.
  const at = known.precision === "time" ? known.time.slice(0, 16) : knownOf(known);
  const date = visitInWords(locale, known);
  return [{ at, words: start ? date : t("en", "timeline.end", { date }) }];
}

function whenOf(kind: RecordKind, record: SavedRecord, locale: string): When[] {
  if (kind === "visits") return whenOfVisit(record, locale);
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  return DATES[kind].flatMap(([field, words]) => {
    const known = valueOf(record, field) as PartialDate | undefined;
    if (!known) return [];
    const date = dateInWords(locale, known);
    return [{ at: known.value, words: words ? t("en", words, { date }) : date }];
  });
}

/** The names of its fields that are dates. They have rows, so the search doesn't need them. */
const dateLabels = (kind: RecordKind): CopyKey[] =>
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  RECORD_FIELDS[kind].flatMap((field) =>
    field.type === "date" || field.type === "time" ? [field.label] : [],
  );

const records = (kind: RecordKind): TimelineKind =>
  source<SavedRecord>({
    kind,
    title: label(kind, "title"),
    one: label(kind, "one"),
    sensitive: label(kind, "sensitive"),
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    list: () => CALLS[kind].list(),
    hrefOf: (id) => recordPage(kind, id),
    show: (record, { locale }) => {
      const when = whenOf(kind, record, locale);
      const said = when.map(({ words }) => words);
      return {
        name: nameOf(kind, record),
        when,
        more: summaryOf(kind, record, locale).filter((words) => !said.includes(words)),
        marks: marksOf(kind, record),
        details: rowsOf(kind, record, locale).flatMap(({ label: name, value }) =>
          value && !dateLabels(kind).includes(name) ? [{ label: t("en", name), text: value }] : [],
        ),
      };
    },
  });

/** Nobody can mark one of these as sensitive: their own list shows what they say, too. */
const neverSensitive = <T extends object>(one: T) => ({ ...one, sensitivity: "standard" });

/** As many as the API gives at once. */
const AT_ONCE = 200;

async function allCheckIns(): Promise<CheckIn[]> {
  const all = new Map<string, CheckIn>();
  for (;;) {
    const [before, last] = [all.size, [...all.values()].at(-1)];
    // With the last one again, because another can be of the same moment.
    const found = await api.listCheckIns(AT_ONCE, last && { until: last.scoredAt });
    for (const one of found) all.set(one.id, one);
    if (found.length < AT_ONCE || all.size === before) return [...all.values()];
  }
}

export const TIMELINE: TimelineKind[] = [
  records("conditions"),
  records("medications"),
  records("allergies"),
  records("vaccines"),
  records("visits"),
  records("results"),
  source({
    kind: "measurements",
    title: "measurements.title",
    one: "measurements.add.short",
    sensitive: "measurements.add.short",
    list: async () => (await api.listMeasurements()).map(neverSensitive),
    hrefOf: measurementPage,
    show: ({ reading, measuredOn, notes, ...from }, { locale }) => ({
      name: valueInWords(reading),
      when: [{ at: measuredOn, words: dayInWords(locale, measuredOn) }],
      more: [t("en", `measurements.kind.${reading.kind}`)],
      marks: marksOfMeasurement(from),
      details: notes ? [{ label: t("en", "journal.note"), text: notes }] : [],
    }),
  }),
  source({
    kind: "checkIns",
    title: "journal.title",
    one: "journal.one",
    sensitive: "journal.one",
    list: async () => (await allCheckIns()).map(neverSensitive),
    hrefOf: checkInPage,
    show: (checkIn, { day }) => ({
      // One with neither has a note.
      name:
        [...scoresInWords(checkIn), ...checkIn.symptoms.map(symptomInWords)].join(" · ") ||
        t("en", "journal.hasNote"),
      when: [{ at: momentHere(checkIn.scoredAt), words: day(checkIn.scoredAt) }],
      more: [],
      marks: [],
      details: checkIn.freeText ? [{ label: t("en", "journal.note"), text: checkIn.freeText }] : [],
    }),
  }),
  source({
    kind: "documents",
    title: "nav.documents",
    one: "vault.oneTitle",
    sensitive: "vault.sensitive",
    list: () => api.listDocuments(),
    hrefOf: documentPage,
    show: (document, { day }) => ({
      name: document.title,
      when: [
        {
          at: momentHere(document.createdAt),
          words: t("en", "records.addedOn", { date: day(document.createdAt) }),
        },
      ],
      more: [kindOf(document)].filter((kind) => kind !== null),
      marks: [],
      details: [],
    }),
  }),
];
