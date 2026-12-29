// What of a form is open, and what is folded with a summary of what is in it.

import { t, type CopyKey } from "@familia/copy";
import {
  knownInWords,
  problemOfParts,
  timeOf,
  writtenParts,
  type DateParts,
  type RecordKind,
} from "@familia/domain";
import { dateIn, RECORD_FIELDS, textIn, type FieldSpec, type Form } from "@familia/records";

import { inOneLine } from "../lib/one-line";

type Fold = { title: CopyKey; names: string[] };

const NOTES: Fold = { title: "phone.rec.notes", names: ["notes"] };

/** First what is needed and what nearly everyone knows, by the names of the fields. */
const GROUPS: Record<RecordKind, { open: string[]; folds: Fold[] }> = {
  conditions: {
    open: ["name", "status", "onset"],
    folds: [{ title: "phone.rec.more", names: ["severity", "resolved"] }, NOTES],
  },
  medications: {
    open: ["name", "doseText", "frequencyText", "status"],
    folds: [
      { title: "phone.rec.since", names: ["startDate", "stopDate"] },
      { title: "phone.rec.how", names: ["route", "reason", "prescriber", "pharmacy"] },
      NOTES,
    ],
  },
  allergies: {
    open: ["allergen", "allergyType", "reaction", "severity"],
    folds: [{ title: "phone.rec.since", names: ["status", "firstObserved"] }, NOTES],
  },
  vaccines: {
    open: ["name", "status", "administeredAt"],
    folds: [{ title: "phone.rec.more", names: ["lotNumber"] }, NOTES],
  },
  visits: {
    open: ["type", "startTime", "status"],
    folds: [
      {
        title: "phone.rec.where",
        names: ["providerName", "facilityName", "setting", "location"],
      },
      { title: "phone.rec.more", names: ["reason", "endTime"] },
      NOTES,
    ],
  },
  results: {
    open: ["name", "value", "unit", "referenceRange", "flag", "takenOn"],
    folds: [{ title: "phone.rec.more", names: ["performedBy", "panel", "status"] }, NOTES],
  },
};

/** The fields of a form in their groups. One that no group names is open, so none is ever lost. */
export function groupsOf(kind: RecordKind): {
  open: FieldSpec[];
  folds: { title: CopyKey; fields: FieldSpec[] }[];
} {
  // eslint-disable-next-line security/detect-object-injection -- one of six names
  const [fields, { open, folds }] = [RECORD_FIELDS[kind], GROUPS[kind]];
  const named = (names: string[]) =>
    names.flatMap((name) => fields.filter((field) => field.name === name));
  const all = [...open, ...folds.flatMap(({ names }) => names)];
  return {
    open: [...named(open), ...fields.filter(({ name }) => !all.includes(name))],
    folds: folds.map(({ title, names }) => ({ title, fields: named(names) })),
  };
}

/** Which dates say that something is over. Their summary says so. */
const ENDS = ["resolved", "stopDate", "endTime"];
/** Longer than this, a summary says how many there are. */
const LONG = 40;

const BARE = /^(yes|no|not sure)$/i;

/** What is in a fold, in a few words. Undefined if there is nothing. */
export function summaryIn(fields: FieldSpec[], form: Form, locale: string): string | undefined {
  const said = fields.flatMap((field) => {
    const words = saidOf(field, form, locale);
    return words ? [{ words, isEnd: ENDS.includes(field.name) }] : [];
  });
  const [first] = said;
  if (!first) return undefined;
  const all = inOneLine(said.map(({ words }) => words));
  if (all.length <= LONG) return all;
  if (said.length === 1) return `${all.slice(0, LONG - 1).trimEnd()}…`;
  // That it ended is never hidden behind a number.
  const ends = said.filter(({ isEnd }) => isEnd).map(({ words }) => words);
  return inOneLine([t("en", "phone.rec.filled", { count: said.length }), ...ends]);
}

function saidOf(field: FieldSpec, form: Form, locale: string): string | null {
  const { type, name } = field;
  if (type === "date" || type === "time") {
    const parts = dateIn(form, name);
    // What they typed of it so far would look like an answer.
    if (problemOfParts(parts)) return t("en", "phone.rec.checkDate");
    const date = dateSoFar(parts, locale);
    return date && ENDS.includes(name) ? t("en", "phone.rec.until", { date }) : date;
  }
  const text = textIn(form, name).trim();
  if (type === "text") return text.replace(/\s+/g, " ") || null;
  const choice = field.choices.find(({ value }) => value === text);
  const words = choice && t("en", choice.label);
  // A bare "Yes" says nothing without its question.
  return !words || BARE.test(words) ? null : words;
}

function dateSoFar(parts: DateParts, locale: string): string | null {
  if (!parts.year) return null;
  const date = knownInWords(locale, writtenParts(parts));
  const time = timeOf(parts);
  if (!time) return date;
  const clock = new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" });
  const words = clock.format(new Date(`2000-01-01T${time}:00.000Z`)).replace(/\s/g, " ");
  return t("en", "date.at", { date, time: words });
}
