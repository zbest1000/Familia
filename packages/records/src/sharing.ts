// What someone shares with their family, in words.

import { type CopyKey, doseOf, t } from "@familia/copy";
import {
  type EffectiveSharing,
  notesIn,
  type RecordMark,
  type SharedContents,
  type SharedKind,
  type SharedRecords,
} from "@familia/domain";

import { scoresInWords, symptomInWords } from "./check-ins.js";
import { dateInWords } from "./dates.js";

/** A number as it was typed, or with two decimals if it came from elsewhere with more. */
export const plain = (value: number): string => String(Number(value.toFixed(2)));

/** "2019", "2019-06" or "2019-06-14" in words, as much as is known. */
export const known = (locale: string, date: string | null) => {
  const precision = date?.length === 4 ? "year" : date?.length === 7 ? "month" : "day";
  return date && dateInWords(locale, { value: date, precision });
};

export const kindInWords = (kind: SharedKind): string => t("en", `sharing.kind.${kind}`);

/** "Ben, Mia and Theo". Not with `Intl.ListFormat`: the JavaScript of a phone comes without it. */
export function inOneList(words: string[]): string {
  const last = words.at(-1) ?? "";
  if (words.length < 2) return last;
  return t("en", "list.and", { first: words.slice(0, -1).join(", "), last });
}

/** Such as "Allergies, Visits and Lab results (only those you chose one by one)". */
export const kindsInWords = ({ kinds, someOf }: Pick<EffectiveSharing, "kinds" | "someOf">) =>
  inOneList([
    ...kinds.map(kindInWords),
    ...someOf.map((kind) => t("en", "sharing.some", { kind: kindInWords(kind) })),
  ]);

/** Whether their notes go along, and with what if it's only some. */
export const notesInWords = (sharing: EffectiveSharing): string => {
  const said = notesIn(sharing);
  if (said === "none") return t("en", "sharing.withoutNotes");
  if (said === "all") return t("en", "sharing.withNotes");
  return t("en", "sharing.someNotes", { kinds: inOneList(sharing.notesOf.map(kindInWords)) });
};

/** One record: what it is, and what is known about it, with what matters most first. */
export type Shown = {
  name: string;
  /** Only how severe an allergy is, if it is. It stands out beside the name. */
  tag?: string;
  details: string[];
  /** What a reader must know before relying on it, such as who added it. Below the rest, and quieter. */
  marks: string[];
};
type Maybe = string | null | undefined | false;
const there = (some: Maybe[]) => some.filter((one): one is string => Boolean(one));
const shown = (
  { name, marks = [] }: { name: string; marks?: RecordMark[] },
  ...details: Maybe[]
): Shown => ({ name, details: there(details), marks: marks.map(markInWords) });

/** Those that a mark or a word is needed for. What everyone expects says nothing. */
const STATUS: Record<string, CopyKey> = {
  in_remission: "record.status.in_remission",
  paused: "record.status.paused",
  planned: "record.status.planned",
  preliminary: "record.status.preliminary",
  registered: "record.status.registered",
};
const statusOf = (status: string): Maybe => {
  const key = Object.entries(STATUS).find(([one]) => one === status)?.[1];
  return key && t("en", key);
};
/** They are not the one who added it. */
const markInWords = (mark: RecordMark): string =>
  t("en", mark === "reportedByPatient" ? "shared.addedByThem" : `record.${mark}`);
const severityOf = (severity: string | null): Maybe =>
  severity && severity !== "unknown" && t("en", `field.severity.${severity}` as CopyKey);
/** As on this person's own allergies: what is not severe is said among the rest. */
const isSevere = (severity: string | null) => severity === "severe" || severity === "anaphylaxis";
const allergy = (one: SharedRecords["emergency_card"]["allergies"][number], ...more: Maybe[]) => {
  const severity = severityOf(one.severity);
  const stands = isSevere(one.severity) && severity;
  return {
    ...shown(one, reactionOf(one.reaction), !stands && severity, ...more),
    ...(stands && { tag: stands }),
  };
};
const reactionOf = (reaction: string | null): Maybe =>
  reaction && t("en", "shared.reaction", { reaction });
const reasonOf = (reason: string | null): Maybe => reason && t("en", "shared.reason", { reason });
const noteOf = ({ notes }: { notes: string | null }): Maybe =>
  notes && t("en", "shared.note", { note: notes });

function measured(one: SharedRecords["measurements"]): string {
  const value = plain(one.value);
  if (one.kind === "weight") {
    const unit = one.unit === "lb" ? "lb" : "kg";
    return t("en", `measurements.value.${unit}`, { value });
  }
  if (one.kind === "heart_rate") return t("en", "measurements.value.heart_rate", { value });
  const diastolic = plain(one.secondValue ?? 0);
  return t("en", "measurements.value.blood_pressure", { systolic: value, diastolic });
}

type Dates = { locale: string; moment: (time: string) => string };

/** All kinds but the emergency card, which has parts of its own. */
export function recordsInWords(contents: SharedContents, { locale, moment }: Dates): Shown[] {
  const day = (date: string | null) => known(locale, date);
  const since = (date: string | null) => {
    const said = day(date);
    return said && t("en", "shared.since", { date: said });
  };
  switch (contents.kind) {
    case "conditions":
      return contents.records.map((one) =>
        shown(one, statusOf(one.status), severityOf(one.severity), since(one.since), noteOf(one)),
      );
    case "medications":
      return contents.records.map((one) =>
        shown(
          ...([one, doseOf(one), one.frequency, statusOf(one.status)] as const),
          ...[since(one.since), reasonOf(one.reason), noteOf(one)],
        ),
      );
    case "allergies":
      return contents.records.map((one) => allergy(one, noteOf(one)));
    case "vaccines":
      return contents.records.map((one) => shown(one, day(one.date), noteOf(one)));
    case "visits":
      return contents.records.map((one) =>
        shown(
          { name: t("en", `field.visitType.${one.type}` as CopyKey), marks: one.marks },
          ...[day(one.date), statusOf(one.status), one.provider, one.facility],
          ...[reasonOf(one.reason), noteOf(one)],
        ),
      );
    case "lab_results":
      return contents.records.map((one) =>
        shown(
          one,
          one.value && [one.value, one.unit].filter(Boolean).join(" "),
          one.referenceRange && t("en", "shared.range", { range: one.referenceRange }),
          one.flag && t("en", "shared.flag", { flag: one.flag }),
          ...[day(one.date), statusOf(one.status), noteOf(one)],
        ),
      );
    case "measurements":
      return contents.records.map((one) =>
        shown({ name: measured(one), marks: one.marks }, day(one.date), noteOf(one)),
      );
    case "check_ins":
      return contents.records.map((one) => {
        const { symptoms, at } = one;
        const said = inOneList(symptoms.map(symptomInWords));
        return shown(
          { name: moment(at) },
          ...scoresInWords(one),
          symptoms.length > 0 && t("en", "shared.symptoms", { symptoms: said }),
          noteOf(one),
        );
      });
    case "emergency_card":
      return [];
  }
}

export type CardPart = { title: string; items: Shown[] };

/** The parts of an emergency card that have something in them. */
export function cardInWords(card: SharedRecords["emergency_card"]): CardPart[] {
  const parts: CardPart[] = [
    {
      title: kindInWords("allergies"),
      items: card.allergies.map((one) => allergy(one)),
    },
    {
      title: kindInWords("medications"),
      items: card.medications.map((one) =>
        shown(one, doseOf(one), one.frequency, statusOf(one.status)),
      ),
    },
    {
      title: kindInWords("conditions"),
      items: card.conditions.map((one) => shown(one, statusOf(one.status))),
    },
    {
      title: t("en", "shared.bloodType"),
      items: card.bloodType ? [shown({ name: card.bloodType })] : [],
    },
    {
      title: t("en", "shared.contacts"),
      items: card.contacts.map(({ name, relation, phone }) => shown({ name }, relation, phone)),
    },
  ];
  return parts.filter(({ items }) => items.length > 0);
}
