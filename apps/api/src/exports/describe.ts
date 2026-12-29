// What the doctor packet says of one record or answer. The person sees the same words when
// they choose their sensitive items. Who prescribed something or saw the patient is part of it:
// a doctor may want to call them. Nobody else has a name here, relatives least of all.

import { type CopyKey, doseOf, t } from "@familia/copy";
import { bmiOf, codeSystemName, inUnit, isDenied, recordMarks } from "@familia/domain";

import type { Dates } from "./packet-dates";
import type { Say } from "./printable";
import type { Listed } from "../health-records/record-rows";
import type {
  Allergy,
  Condition,
  Encounter,
  FamilyHistoryEntry,
  HealthAnswers,
  Immunization,
  Medication,
  NoValue,
  PartialDate,
} from "@familia/domain";

export type Records = {
  allergy: Listed<Allergy>;
  medication: Listed<Medication>;
  condition: Listed<Condition>;
  immunization: Listed<Immunization>;
  encounter: Listed<Encounter>;
};
export type RecordKind = keyof Records;

export type Entry = {
  /** Empty if the details say it all. */
  name: string;
  details: string[];
  /** Where it comes from, and what to know before relying on it. */
  marks: string[];
  notes: string;
};

const words = (key: CopyKey, vars?: Record<string, string | number>) => t("en", key, vars);
const labelled = (label: CopyKey, value: string) =>
  words("pdf.labelled", { label: words(label), value });
/** Nothing, if nothing is known. */
const maybe = (label: CopyKey, value: string) => (value ? [labelled(label, value)] : []);
const date = (label: CopyKey, value: PartialDate, dates: Dates) =>
  value ? [labelled(label, dates.partial(value))] : [];

const DESCRIBE: { [K in RecordKind]: (record: Records[K], say: Say, dates: Dates) => Described } = {
  allergy: (record, say, dates) => ({
    name: say(record.allergen, "allergen"),
    details: [
      labelled("pdf.field.type", words(`pdf.type.${record.allergyType}`)),
      labelled("pdf.field.severity", severityOf(record.severity)),
      labelled(
        "pdf.field.reaction",
        say(record.reaction, "reaction") || words("pdf.value.notRecorded"),
      ),
      ...date("pdf.field.firstObserved", record.firstObserved, dates),
      ...codeOf(record, say),
    ],
  }),
  medication: (record, say, dates) => {
    const { doseValue, route } = record;
    const doseText = say(record.doseText, "doseText");
    const doseUnit = doseText ? null : say(record.doseUnit, "doseUnit");
    const dose = doseOf({ doseText, doseValue, doseUnit, route: null });
    return {
      name: say(record.name, "name"),
      details: [
        ...maybe("pdf.field.genericName", say(record.genericName, "genericName")),
        labelled("pdf.field.dose", dose ?? words("pdf.value.notRecorded")),
        ...maybe("pdf.field.route", say(route, "route")),
        ...maybe("pdf.field.frequency", say(record.frequencyText, "frequencyText")),
        ...maybe("pdf.field.reason", say(record.reason, "reason")),
        ...date("pdf.field.startDate", record.startDate, dates),
        ...date("pdf.field.stopDate", record.stopDate, dates),
        ...maybe("pdf.field.prescriber", say(record.prescriber, "prescriber")),
        ...maybe("pdf.field.pharmacy", say(record.pharmacy, "pharmacy")),
        ...codeOf(record, say),
      ],
    };
  },
  condition: (record, say, dates) => ({
    name: say(record.name, "name"),
    details: [
      ...(record.severity === null || record.severity === "unknown"
        ? []
        : [labelled("pdf.field.severity", severityOf(record.severity))]),
      ...date("pdf.field.onset", record.onset, dates),
      ...date("pdf.field.resolved", record.resolved, dates),
      ...codeOf(record, say),
    ],
  }),
  immunization: (record, say, dates) => ({
    name: say(record.name, "name"),
    details: [
      ...(record.administeredAt
        ? date("pdf.field.date", record.administeredAt, dates)
        : [labelled("pdf.field.date", words("pdf.value.notRecorded"))]),
      ...maybe("pdf.field.lotNumber", say(record.lotNumber, "lotNumber")),
      ...codeOf(record, say),
    ],
  }),
  encounter: (record, say, dates) => ({
    name: words(`pdf.visit.${record.type}`),
    details: [
      labelled(
        "pdf.field.date",
        record.startTime
          ? dates.visit(record.startTime, record.startTimePrecision)
          : words("pdf.value.notRecorded"),
      ),
      ...(record.endTime
        ? [labelled("pdf.field.resolved", dates.visit(record.endTime, record.endTimePrecision))]
        : []),
      ...maybe("pdf.field.providerName", say(record.providerName, "providerName")),
      ...maybe("pdf.field.facilityName", say(record.facilityName, "facilityName")),
      ...maybe("pdf.field.location", say(record.location, "location")),
      ...(record.setting === "unknown"
        ? []
        : [labelled("pdf.field.setting", words(`pdf.setting.${record.setting}`))]),
      ...maybe("pdf.field.visitReason", say(record.reason, "reason")),
      ...codeOf(record, say),
    ],
  }),
};
type Described = Pick<Entry, "name" | "details">;

const NOT_KNOWN: Record<RecordKind, CopyKey> = {
  allergy: "pdf.notKnown.allergies",
  medication: "pdf.notKnown.medications",
  condition: "pdf.notKnown.conditions",
  immunization: "pdf.notKnown.vaccines",
  encounter: "pdf.notKnown.visits",
};

export function describeRecord<K extends RecordKind>(
  kind: K,
  record: Records[K],
  { say, dates, withNotes }: { say: Say; dates: Dates; withNotes: boolean },
): Entry {
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const { name, details } = DESCRIBE[kind](record, say, dates);
  return {
    name,
    details,
    marks: marksOf(kind, record),
    notes: withNotes ? say(record.notes, "notes") : "",
  };
}

const SOURCES = [
  "manual",
  "ocr_extracted_reviewed",
  "wearable",
  "fhir_import",
  "clinician_reported",
] as const;

export const sourceInWords = (source: string): string => {
  const known = SOURCES.find((one) => one === source);
  return words(known ? `pdf.source.${known}` : "pdf.source.other");
};

function marksOf<K extends RecordKind>(kind: K, record: Records[K]): string[] {
  const { source, status, changedByUser } = record;
  const verificationStatus = "verificationStatus" in record ? record.verificationStatus : undefined;
  // Each other one is said here too: where the person chooses, no heading says it.
  const isStatusShown = !["active", "finished", "unknown"].includes(status);
  // Only the vaccines that were given are "completed" by being in their list.
  const isGiven = kind === "immunization" && status === "completed";
  const marks = recordMarks({ source, status, verificationStatus });
  return [
    sourceInWords(source),
    ...(changedByUser ? [words("pdf.changed")] : []),
    // What a clinician confirmed is what it said before the patient changed it.
    ...(verificationStatus === "confirmed" && !changedByUser ? [words("pdf.confirmed")] : []),
    ...(verificationStatus !== undefined && isDenied({ verificationStatus })
      ? [words("record.refuted")]
      : marks
          // The source says the first two already.
          .filter(
            (mark) => !["reportedByPatient", "fromClinician", "statusNotStated"].includes(mark),
          )
          .map((mark) => words(`record.${mark}`))),
    // eslint-disable-next-line security/detect-object-injection -- one of five names
    ...(status === "unknown" ? [words(NOT_KNOWN[kind])] : []),
    ...(isStatusShown && !isGiven ? [words(`record.status.${status}` as CopyKey)] : []),
  ];
}

function severityOf(severity: Allergy["severity"]): string {
  if (severity === null) return words("pdf.value.notRecorded");
  return words(severity === "unknown" ? "pdf.value.notKnown" : `pdf.severity.${severity}`);
}

function codeOf(
  { code, codeSystem }: { code?: string | null; codeSystem?: string | null },
  say: Say,
): string[] {
  const shown = say(code, "code");
  if (!shown) return [];
  // Without one, a reader could take it for a code of the system that they know best.
  const system = say(codeSystemName(codeSystem), "codeSystem") || words("pdf.code.systemNotKnown");
  return [labelled("pdf.field.code", `${shown} (${system})`)];
}

// ─── Answers ──────────────────────────────────────────────────────────────

/** Never "no": the patient doesn't know, prefers not to say, or was not asked or didn't answer. */
const noValue = (state: NoValue) => words(`pdf.value.${state}`);

/** A detail of an answer: a value, or why there is none. */
const detail = <T>(label: CopyKey, value: T | NoValue | undefined, show: (value: T) => string) => {
  if (value === undefined) return labelled(label, words("pdf.value.notRecorded"));
  if (value === "unknown" || value === "declined") {
    return labelled(label, noValue(value as NoValue));
  }
  return labelled(label, show(value as T));
};

/** Who said it, and when. */
export const said = (what: string, at: string | undefined, dates: Dates): string =>
  at === undefined
    ? words("pdf.said", { what })
    : words("pdf.saidOn", { what, date: dates.saidOn(at) });

/** An answer without a value, or that there is none. Null if it has one. */
export function withoutValue(
  what: string,
  answer: { state: string; at?: string } | undefined,
  dates: Dates,
): string | null {
  if (!answer) return words("pdf.notRecorded", { what });
  if (answer.state === "answered") return null;
  const key = answer.state === "unknown" ? "pdf.unknown" : "pdf.declined";
  const text = words(key, { what });
  if (!answer.at) return text;
  return words("pdf.answeredOn", { what: text, date: dates.saidOn(answer.at) });
}

export type AnswerText = { statement: string; details: string[] };

export function smokingText(
  answer: Extract<HealthAnswers["smoking"], { state: "answered" }>,
  dates: Dates,
): AnswerText {
  const { status, perDay, years, stopped } = answer.value;
  return {
    statement: said(words(`pdf.smoking.${status}`), answer.at, dates),
    details:
      status === "never"
        ? []
        : [
            detail("pdf.smoking.perDay", perDay, String),
            detail("pdf.smoking.years", years, String),
            ...(status === "former" ? [detail("pdf.smoking.stopped", stopped, dates.partial)] : []),
          ],
  };
}

export function cancerText(
  answer: Extract<HealthAnswers["hadCancer"], { state: "answered" }>,
  say: Say,
  dates: Dates,
): AnswerText {
  const { had, which } = answer.value;
  const list = (names: string[]) => names.map((name) => say(name, "hadCancer")).join(", ");
  return {
    statement: said(words(had ? "pdf.hadCancer.yes" : "pdf.hadCancer.no"), answer.at, dates),
    details: had ? [detail("pdf.which", which, list)] : [],
  };
}

export function geneText(
  answer: Extract<HealthAnswers["riskGene"], { state: "answered" }>,
  say: Say,
  dates: Dates,
): AnswerText {
  const { has, which } = answer.value;
  const nameOf = ({ name }: { name: string }) => say(name, "riskGene");
  return {
    statement: said(words(has ? "pdf.riskGene.yes" : "pdf.riskGene.no"), answer.at, dates),
    details: has ? [detail("pdf.which", which, nameOf)] : [],
  };
}

export function describeRelative(entry: FamilyHistoryEntry): Entry {
  const name = labelled(`pdf.relative.${entry.relative}`, words(`pdf.cancer.${entry.condition}`));
  const age = detail("pdf.ageAtDiagnosis", entry.ageAtDiagnosis ?? undefined, String);
  return { name, details: [age], marks: [words("pdf.source.manual")], notes: "" };
}

/** Sex at birth, organs, height, weight and blood type: one line for each. */
export function basicsText(
  answers: HealthAnswers,
  bloodType: string,
  dates: Dates,
): { line: string; about?: string }[] {
  const { sexAtBirth, organs, heightCm, weightKg } = answers;
  const line = (
    label: CopyKey,
    answer: { state: string; at?: string } | undefined,
    value: string,
  ) => withoutValue(words(label), answer, dates) ?? said(labelled(label, value), answer?.at, dates);
  return [
    {
      line: line(
        "pdf.sexAtBirth",
        sexAtBirth,
        sexAtBirth?.state === "answered" ? words(`pdf.sexAtBirth.${sexAtBirth.value}`) : "",
      ),
    },
    {
      line: line("pdf.organs", organs, organs?.state === "answered" ? organsOf(organs.value) : ""),
      ...(organs?.state === "answered" && { about: words("pdf.organs.about") }),
    },
    {
      line: line(
        "pdf.heightCm",
        heightCm,
        heightCm?.state === "answered" ? heightOf(heightCm.typed) : "",
      ),
    },
    {
      line: line(
        "pdf.weightKg",
        weightKg,
        weightKg?.state === "answered" ? weightOf(weightKg.typed) : "",
      ),
    },
    ...(heightCm?.state === "answered" && weightKg?.state === "answered"
      ? [{ line: labelled("pdf.bmi", String(bmiOf(heightCm.typed, weightKg.typed))) }]
      : []),
    ...(bloodType ? [{ line: said(labelled("pdf.bloodType", bloodType), undefined, dates) }] : []),
  ];
}

function organsOf(organs: (keyof typeof ORGANS)[]): string {
  if (organs.length === 0) return words("pdf.organs.none");
  // eslint-disable-next-line security/detect-object-injection -- one of five names
  const names = organs.map((organ) => words(ORGANS[organ]));
  return words("pdf.organs.has", { organs: names.join(", ") });
}
const ORGANS = {
  cervix: "pdf.organ.cervix",
  uterus: "pdf.organ.uterus",
  ovaries: "pdf.organ.ovaries",
  breasts: "pdf.organ.breasts",
  prostate: "pdf.organ.prostate",
} as const;

type Typed<K extends "heightCm" | "weightKg"> = Extract<
  HealthAnswers[K],
  { state: "answered" }
>["typed"];

/** As they typed it first, and then for a reader who is used to the other unit. */
function heightOf(typed: Typed<"heightCm">): string {
  const metric = `${inUnit(typed, "cm")} cm`;
  const inches = inUnit(typed, "in");
  const feet = Math.floor(inches / 12);
  const rest = Number((inches - feet * 12).toFixed(2));
  const imperial = words("pdf.feet", { feet, inches: rest });
  return typed.unit === "cm" ? `${metric} (${imperial})` : `${imperial} (${metric})`;
}

function weightOf(typed: Typed<"weightKg">): string {
  const [metric, imperial] = [`${inUnit(typed, "kg")} kg`, `${inUnit(typed, "lb")} lb`];
  return typed.unit === "kg" ? `${metric} (${imperial})` : `${imperial} (${metric})`;
}
