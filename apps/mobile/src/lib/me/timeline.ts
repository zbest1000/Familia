// Everything that the timeline shows, in the order of its filter. The search works on the phone:
// what someone looks for goes nowhere.

import { doseOf, t, type CopyKey } from "@familia/copy";
import {
  CHECK_IN_QUESTIONS,
  isSensitive,
  knownOf,
  RECORD_KINDS,
  visitTimeOf,
  type CheckIn,
  type OnTimeline,
  type PartialDate,
} from "@familia/domain";

import { DOCUMENTS, recordRoutes } from "../../records/routes";
import { nameOf, symptomInWords } from "../../screens/check-ins/answers";
import { valueInWords } from "../../screens/measurements/words";
import { api } from "../api";
import { inOneLine } from "../one-line";

import { marksInList, measurementMarks, resultInRow, visitInWords } from "./records";

import type { Dates } from "./dates";
import type { Kind } from "../../ui";

type Shown = {
  name: string;
  /** The number or the words that it is about, exactly as they are. It stands in ink. */
  value?: string | undefined;
  /** The value for a screen reader, where that needs more words. */
  said?: string[];
  /** The name says already of which kind it is. */
  saysKind?: boolean;
  /** Each makes a row of its own. With none, there is one row, where the date is not known. */
  when: { at: string; words: string }[];
  /** The most useful of the rest, in a few words. Each is a line of its own. */
  more: string[];
  /** What to know before relying on it. */
  marks: string[];
  /** What the row doesn't show. The search looks at it too, and names the `label`. */
  details: { label: string; text: string }[];
};

export type TimelineItem = OnTimeline &
  Omit<Shown, "when"> & {
    id: string;
    kind: Kind;
    one: string;
    when: string | null;
    /** It is sensitive, and the row has nothing of it. */
    isHidden: boolean;
  };

export type TimelineKind = {
  kind: Kind;
  title: CopyKey;
  load: (dates: Dates) => Promise<TimelineItem[]>;
};

/** Which screen shows one of them, and what to open it with. */
export function screenOf(kind: Kind, id: string): [route: string, params: object] {
  if (kind === "documents") return [DOCUMENTS.one, { id }];
  if (kind === "measurements") return ["ChangeMeasurement", { id }];
  if (kind === "checkIns") return ["OneCheckIn", { id }];
  const record = RECORD_KINDS.find((one) => one === kind);
  if (!record) throw new Error(`the timeline has no ${kind}`);
  return [recordRoutes(record).one, { kind: record, id }];
}

type Saved = { id: string; createdAt: string; sensitivity: string };

const two = (number: number) => String(number).padStart(2, "0");
/** A moment as the clock shows it where the phone is. */
export function momentHere(time: string): string {
  const d = new Date(time);
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `${day}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * Of a sensitive record, a row has nothing that the record says, not even that it has a date:
 * only its kind, on the day it was added. That is decided here, for every kind, and one that
 * doesn't say how sensitive it is counts as sensitive.
 */
export function source<T extends Saved>(one: {
  kind: Kind;
  title: CopyKey;
  one: CopyKey;
  /** What stands in place of the name of a sensitive one. */
  sensitive: CopyKey;
  list: () => Promise<T[]>;
  /** Never asked about a sensitive one. */
  show: (record: T, dates: Dates) => Shown;
}): TimelineKind {
  return {
    kind: one.kind,
    title: one.title,
    load: async (dates) =>
      (await one.list()).flatMap((record): TimelineItem[] => {
        const { id, createdAt } = record;
        const shared = { id, kind: one.kind, one: t("en", one.one), addedAt: createdAt };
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
  };
}

const known = (...all: (string | null | false | undefined)[]): string[] =>
  all.filter((one): one is string => Boolean(one));

const on = (dates: Dates, date: PartialDate | undefined, words?: CopyKey) => {
  if (!date) return [];
  const said = dates.date(date.value);
  return [{ at: date.value, words: words ? t("en", words, { date: said }) : said }];
};

const details = (...all: [CopyKey, string | null | undefined][]): Shown["details"] =>
  all.flatMap(([label, text]) => (text ? [{ label: t("en", label), text }] : []));

const severity = (value: string | null) =>
  value && value !== "unknown" ? t("en", `field.severity.${value}` as CopyKey) : null;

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

/**
 * The answers in the order of the form, shorter than on its own page: there can be one each day. The
 * numbers are the first line, at the same place in each row, and the symptoms the next. They have
 * commas: a dot would stand alone at the end of many lines.
 */
function checkInInWords(checkIn: CheckIn): string[] {
  const scores = CHECK_IN_QUESTIONS.flatMap((question) => {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const value = checkIn[question];
    if (value === null) return [];
    // The number stays with its name.
    return [
      t("en", "phone.num.score", { question: nameOf(question), value }).replace(" ", "\u00a0"),
    ];
  });
  const symptoms = checkIn.symptoms.map(symptomInWords);
  const said = known(scores.join(", "), symptoms.join(", "));
  // One with neither has a note.
  return said.length > 0 ? said : [t("en", "journal.hasNote")];
}

export const TIMELINE: TimelineKind[] = [
  source({
    kind: "conditions",
    title: "conditions.title",
    one: "conditions.one",
    sensitive: "conditions.sensitive",
    list: () => api.listConditions(),
    show: (one, dates) => ({
      name: one.name,
      when: [...on(dates, one.onset, "timeline.start"), ...on(dates, one.resolved, "timeline.end")],
      more: known(severity(one.severity)),
      marks: marksInList("conditions", one),
      details: details(["field.notes", one.notes]),
    }),
  }),
  source({
    kind: "medications",
    title: "medications.title",
    one: "medications.one",
    sensitive: "medications.sensitive",
    list: () => api.listMedications(),
    show: (one, dates) => ({
      name: one.name,
      when: [
        ...on(dates, one.startDate, "timeline.start"),
        ...on(dates, one.stopDate, "timeline.end"),
      ],
      more: known(inOneLine([doseOf(one), one.route, one.frequencyText])),
      marks: marksInList("medications", one),
      details: details(
        ["field.reason", one.reason],
        ["field.prescriber", one.prescriber],
        ["field.pharmacy", one.pharmacy],
        ["field.notes", one.notes],
      ),
    }),
  }),
  source({
    kind: "allergies",
    title: "allergies.title",
    one: "allergies.one",
    sensitive: "allergies.sensitive",
    list: () => api.listAllergies(),
    show: (one, dates) => ({
      name: one.allergen,
      when: on(dates, one.firstObserved, "timeline.firstNoticed"),
      more: known(inOneLine([severity(one.severity), one.reaction])),
      marks: marksInList("allergies", one),
      details: details(["field.notes", one.notes]),
    }),
  }),
  source({
    kind: "vaccines",
    title: "vaccines.title",
    one: "vaccines.one",
    sensitive: "vaccines.sensitive",
    list: () => api.listImmunizations(),
    show: (one, dates) => ({
      name: one.name,
      when: on(dates, one.administeredAt),
      more: [],
      marks: marksInList("vaccines", one),
      details: details(["field.lotNumber", one.lotNumber], ["field.notes", one.notes]),
    }),
  }),
  source({
    kind: "visits",
    title: "visits.title",
    one: "visits.one",
    sensitive: "visits.sensitive",
    list: () => api.listVisits(),
    show: (one, dates) => {
      const start = visitTimeOf(one, "startTime");
      const time = start ?? visitTimeOf(one, "endTime");
      const date = time && visitInWords(dates.locale, time);
      return {
        name: t("en", `field.visitType.${one.type}`),
        // A visit is on the timeline once, also a long one.
        when: time
          ? [
              {
                at: time.precision === "time" ? time.time.slice(0, 16) : knownOf(time),
                words: start ? (date ?? "") : t("en", "timeline.end", { date: date ?? "" }),
              },
            ]
          : [],
        more: known(one.reason && t("en", "record.visitReason", { reason: one.reason })),
        marks: marksInList("visits", one),
        details: details(
          ["field.providerName", one.providerName],
          ["field.facilityName", one.facilityName],
          ["field.location", one.location],
          ["field.notes", one.notes],
        ),
      };
    },
  }),
  source({
    kind: "results",
    title: "results.title",
    one: "results.one",
    sensitive: "results.sensitive",
    list: () => api.listLabResults(),
    show: (one, dates) => {
      // As in their own list: with the lab's mark below the result.
      const { value, said } = resultInRow(one);
      return {
        name: one.name,
        when: on(dates, one.takenOn),
        ...{ value, said },
        more: [],
        marks: marksInList("results", one),
        details: details(
          ["field.performedBy", one.performedBy],
          ["field.panel", one.panel],
          ["field.notes", one.notes],
        ),
      };
    },
  }),
  source({
    kind: "measurements",
    title: "measurements.title",
    one: "measurements.add.short",
    sensitive: "measurements.add.short",
    list: async () => (await api.listMeasurements()).map(neverSensitive),
    show: ({ reading, measuredOn, notes, ...from }, dates) => ({
      name: t("en", `measurements.kind.${reading.kind}`),
      value: valueInWords(reading),
      saysKind: true,
      when: [{ at: measuredOn, words: dates.date(measuredOn) }],
      more: [],
      marks: measurementMarks(from),
      details: details(["journal.note", notes]),
    }),
  }),
  source({
    kind: "checkIns",
    title: "journal.title",
    one: "journal.one",
    sensitive: "journal.one",
    list: async () => (await allCheckIns()).map(neverSensitive),
    show: (checkIn, dates) => ({
      name: t("en", "journal.one"),
      saysKind: true,
      when: [{ at: momentHere(checkIn.scoredAt), words: dates.day(checkIn.scoredAt) }],
      more: checkInInWords(checkIn),
      marks: [],
      details: details(["journal.note", checkIn.freeText]),
    }),
  }),
  source({
    kind: "documents",
    title: "nav.documents",
    one: "vault.oneTitle",
    sensitive: "vault.sensitive",
    list: () => api.listDocuments(),
    show: ({ title, createdAt }, dates) => ({
      name: title,
      when: [
        {
          at: momentHere(createdAt),
          words: t("en", "records.addedOn", { date: dates.day(createdAt) }),
        },
      ],
      more: [],
      marks: [],
      details: [],
    }),
  }),
];
