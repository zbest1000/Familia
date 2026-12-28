// Results of laboratory tests. Each is an Observation, and a DiagnosticReport holds those that
// the lab's report has under one name, such as "Lipid panel".

import { quantityOf, ucumOf } from "@familia/domain";

import { madeId } from "./answers.js";
import { fromPartialDate, toPartialDate } from "./dates.js";
import {
  UNKNOWN_CODING,
  assertResourceType,
  clean,
  cleanText,
  conceptText,
  fromCode,
  fromCodedConcept,
  fromMeta,
  fromNotes,
  joinTexts,
  originalText,
  patientReference,
  readOriginalText,
  textConcept,
  toCode,
  toCodedConcept,
  toMeta,
  toNotes,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses, reportLoss, reviewWords } from "./losses.js";
import { UCUM } from "./observation.js";
import { isUserReported } from "./record.js";
import { tidy } from "./tidy.js";

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { RecordInput } from "./record.js";
import type { LabQuantity, LabResult, PartialDate, SensitivityTier } from "@familia/domain";
import type {
  CodeableConcept,
  Coding,
  DiagnosticReport,
  Observation,
  ObservationReferenceRange,
  Quantity,
  Reference,
} from "fhir/r4";

const LOINC = "http://loinc.org";
const CATEGORIES = "http://terminology.hl7.org/CodeSystem/observation-category";
const SECTIONS = "http://terminology.hl7.org/CodeSystem/v2-0074";
/** In v3-ObservationValue: "patient reported". */
const PATIENT_REPORTED: Coding = {
  system: "http://terminology.hl7.org/CodeSystem/v3-ObservationValue",
  code: "PATRPT",
  display: "patient reported",
};

/** `panel`, `panelCode` and `panelCodeSystem` are in the report, not in the observation. */
type Panel = Pick<LabResult, "panel" | "panelCodeSystem" | "panelCode">;
export type LabResultInput = RecordInput<LabResult>;
type ObservationInput = Omit<LabResultInput, keyof Panel>;
/** Without a source, it was read from a FHIR resource. */
type Sourced<T> = T & { source?: LabResult["source"] };

const STATUS_CODE = {
  registered: "registered",
  preliminary: "preliminary",
  final: "final",
  amended: "amended",
  corrected: "corrected",
  cancelled: "cancelled",
  entered_in_error: "entered-in-error",
  unknown: "unknown",
} as const satisfies Record<LabResult["status"], Observation["status"]>;
const STATUS_FROM_CODE = Object.fromEntries(
  Object.entries(STATUS_CODE).map(([ours, code]) => [code, ours as LabResult["status"]]),
);

/** Whether an observation is the result of a laboratory test, and not a weight or an answer. */
export const isLabObservation = ({ category }: Observation): boolean =>
  (category ?? []).some(({ coding }) =>
    coding?.some(({ system, code }) => system === CATEGORIES && code === "laboratory"),
  );

export function toFhirLabResult(record: LabResult, ref: PatientRef): Observation {
  const resource = build(record, ref);
  // A lab's result that a person has copied is not one that the lab has sent.
  const tag = isUserReported(record.source) ? [PATIENT_REPORTED] : undefined;
  return clean<Observation>({ ...resource, meta: { ...resource.meta, tag }, id: record.id });
}

/** US Core needs at least the day, or that it is unknown. */
const usProfile = (name: string, date: PartialDate) =>
  !date || date.precision === "day" ? name : undefined;

function build(input: Sourced<ObservationInput>, ref: PatientRef): Observation {
  const takenOn = fromPartialDate(input.takenOn);
  const value = toValue(input);
  return clean<Observation>({
    resourceType: "Observation",
    meta: toMeta(
      input.sensitivity,
      ref.region,
      usProfile("us-core-observation-lab", input.takenOn),
    ),
    status: toCode(STATUS_CODE, input.status, "LabResult.status"),
    category: [{ coding: [{ system: CATEGORIES, code: "laboratory" }] }],
    code: toCodedConcept(input),
    subject: patientReference(ref),
    effectiveDateTime: takenOn,
    _effectiveDateTime: takenOn ? undefined : unknownValue(),
    performer: toPerformer(input.performedBy),
    ...(value ?? { dataAbsentReason: { coding: [UNKNOWN_CODING] } }),
    // The lab's own words. We never make one of these from a value.
    interpretation: [textConcept(input.flag) ?? {}],
    referenceRange: [{ text: cleanText(input.referenceRange) }],
    note: toNotes(input.notes),
  });
}

const toPerformer = (name: string | null): Reference[] => [{ display: cleanText(name) }];

/** Without an exponent. */
const plain = (number: number): string =>
  number.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 });
const written = ({ number, comparator }: LabQuantity) => `${comparator ?? ""}${plain(number)}`;

/**
 * A number with its unit, and with what was typed if that has another look: "6.70" says how
 * exact it is. Anything else is text, which a reader sees with its unit.
 */
function toValue(input: Sourced<ObservationInput>): Partial<Observation> | null {
  const { value, unit, unitCode, source = "fhir_import" } = input;
  const text = cleanText(value);
  const unitText = cleanText(unit);
  if (!text) return null;
  const quantity = quantityOf(text, source);
  if (!quantity) {
    if (!unitText) return { valueString: text };
    return {
      valueString: `${text} ${unitText}`,
      _valueString: { extension: [originalText(text)] },
    };
  }
  return {
    valueQuantity: clean<Quantity>({
      extension: written(quantity) === text ? undefined : [originalText(text)],
      value: quantity.number,
      comparator: quantity.comparator,
      unit: unitText,
      system: unitCode ? UCUM : undefined,
      code: unitCode ?? undefined,
    }),
  };
}

type Value = Pick<LabResult, "value" | "unit" | "unitCode">;
const NO_VALUE: Value = { value: null, unit: null, unitCode: null };

/** `exact`: the element that is kept as text, with nothing left out. */
function readValue(resource: Observation): Value & { exact?: string } {
  const { valueQuantity, valueString, valueInteger, valueCodeableConcept, valueRatio } = resource;
  if (valueQuantity) return readQuantity(valueQuantity);
  if (valueString !== undefined) {
    const text = cleanText(valueString) ?? null;
    const typed = readOriginalText(resource._valueString);
    const unit = typed && text?.startsWith(`${typed} `) ? text.slice(typed.length + 1) : null;
    if (typed && unit) return { value: typed, unit, unitCode: ucumOf(unit) };
    return { ...NO_VALUE, value: text };
  }
  if (typeof valueInteger === "number") {
    return { ...NO_VALUE, value: plain(valueInteger), exact: "valueInteger" };
  }
  if (valueCodeableConcept) return { ...NO_VALUE, value: conceptText(valueCodeableConcept) };
  const { numerator, denominator } = valueRatio ?? {};
  // A titer, such as 1:80.
  const isPlain = (part: Quantity | undefined) =>
    typeof part?.value === "number" && Object.keys(part).length === 1;
  if (isPlain(numerator) && isPlain(denominator)) {
    const value = `${plain(numerator?.value ?? 0)}:${plain(denominator?.value ?? 0)}`;
    return { ...NO_VALUE, value, exact: "valueRatio" };
  }
  return NO_VALUE;
}

function readQuantity(quantity: Quantity): Value {
  const { value, comparator, unit, system, code } = quantity;
  if (typeof value !== "number") return NO_VALUE;
  const said = written({ number: value, ...(comparator && { comparator }) } as LabQuantity);
  const typed = readOriginalText(quantity);
  const read = typed === undefined ? null : quantityOf(typed, "fhir_import");
  return {
    // Words beside a number could say something else than the number.
    value: typed && read && written(read) === said ? typed : said,
    unit: cleanText(unit) ?? cleanText(code) ?? null,
    unitCode: system === UCUM ? (cleanText(code) ?? null) : null,
  };
}

const hasText = ({ text }: ObservationReferenceRange) => cleanText(text) !== undefined;

/** What the lab wrote, or else its two numbers: "3.5 to 5 mmol/L". */
function rangeText(range: ObservationReferenceRange): string | null {
  if (hasText(range)) return cleanText(range.text) ?? null;
  const side = (quantity: Quantity | undefined) => quantity && readQuantity(quantity);
  const [low, high] = [side(range.low), side(range.high)];
  const unit = high?.unit ?? low?.unit;
  if (low?.value && high?.value) {
    const lowUnit = low.unit !== high.unit && low.unit ? ` ${low.unit}` : "";
    return joinTexts([`${low.value}${lowUnit} to ${high.value}`, unit], " ");
  }
  const only = low?.value ? `${low.value} or more` : high?.value ? `${high.value} or less` : null;
  if (!only) return null;
  return unit ? only.replace(" or ", ` ${unit} or `) : only;
}

/** With its LOINC code if it has one, wherever that stands among the others. */
function fromTestConcept(concept: CodeableConcept | undefined) {
  const kept = fromCodedConcept(concept);
  const loinc = concept?.coding?.find(({ system, code }) => system === LOINC && cleanText(code));
  return loinc ? { ...kept, codeSystem: LOINC, code: loinc.code ?? null } : kept;
}

const firstPerformer = (performers: Reference[] | undefined): string | null =>
  cleanText(performers?.find(({ display }) => cleanText(display))?.display) ?? null;

const startOf = (resource: Observation | DiagnosticReport): PartialDate =>
  toPartialDate(resource.effectiveDateTime ?? resource.effectivePeriod?.start);

/** These say something about the value that our record has no place for. */
const ASKS = [
  /^Observation\.(component|hasMember|focus)\b/,
  /^Observation\.value(?!CodeableConcept\b)/,
  /^Observation\.referenceRange\[\d+\]\.(appliesTo|age)\b/,
];

/** The panel stays empty: only the report says it. See `withReport`. */
export function fromFhirLabResult(source: Observation): Imported<LabResultInput> {
  assertResourceType(source, "Observation");
  const { resource, wrong } = tidy(source);
  const { exact, ...value } = readValue(resource);
  const ranges = resource.referenceRange ?? [];
  const input: ObservationInput = {
    ...fromTestConcept(resource.code),
    status: fromCode(STATUS_FROM_CODE, resource.status) ?? "unknown",
    ...value,
    referenceRange: joinTexts(ranges.map(rangeText), "; "),
    flag: joinTexts(resource.interpretation?.map(conceptText) ?? [], ", "),
    takenOn: startOf(resource),
    performedBy: firstPerformer(resource.performer),
    sensitivity: fromMeta(resource.meta),
    notes: fromNotes(resource.note),
  };

  // Of a range without words, the numbers are in our text.
  const inOurText = (path: string) => {
    const at = /^Observation\.referenceRange\[(\d+)\](\.(low|high)\b|$)/.exec(path)?.[1];
    const range = at === undefined ? undefined : ranges[Number(at)];
    if (path === `Observation.${exact}`) return true;
    return range !== undefined && !hasText(range) && !range.appliesTo && !range.age;
  };
  const losses: MappingLoss[] = findLosses(resource, build(input, REBUILD_REF), {
    code: [input.name],
    valueCodeableConcept: [input.value],
    interpretation: resource.interpretation?.map(conceptText),
    referenceRange: ranges.map(({ text }) => text),
    note: resource.note?.map(({ text }) => text),
  })
    .filter(({ path }) => !inOurText(path))
    .map((loss) =>
      ASKS.some((pattern) => pattern.test(loss.path)) ? { ...loss, kind: "needs_review" } : loss,
    );
  losses.push(...wrong.map((path) => ({ path, kind: "needs_review" as const })));
  reviewWords(losses, "Observation.code", resource.code, input.name);
  reviewWords(losses, "Observation.valueCodeableConcept", resource.valueCodeableConcept);
  const { unit, unitCode } = input;
  const usual = ucumOf(unit);
  if (usual && unitCode && usual !== unitCode) {
    reportLoss(losses, "Observation.valueQuantity.unit", "needs_review");
  }
  if (!input.name) losses.push({ path: "Observation.code", kind: "missing" });
  if (input.value === null && !resource.dataAbsentReason) {
    losses.push({ path: "Observation.value", kind: "missing" });
  }
  if (input.status === "entered_in_error") {
    losses.push({ path: "Observation.status", kind: "entered_in_error" });
  }
  return {
    ...{ ...input, panel: null, panelCodeSystem: null, panelCode: null },
    subjectReference: resource.subject?.reference ?? null,
    losses,
  };
}

// ─── The report ───────────────────────────────────────────────────────────

/** What a report says of all its results. */
export type LabReportInput = Panel &
  Pick<LabResult, "takenOn" | "performedBy"> & {
    status: DiagnosticReport["status"];
    sensitivity: SensitivityTier;
    /** The observations in it, as the resource names them: "Observation/123". */
    results: string[];
  };

/**
 * One report for the results that have the same panel, day and lab. Results without a panel are
 * in none, because nobody said that they belong together.
 */
export function toFhirLabReports(records: LabResult[], ref: PatientRef): DiagnosticReport[] {
  const groups = new Map<string, LabResult[]>();
  for (const record of records) {
    if (!cleanText(record.panel)) continue;
    const { panel, panelCodeSystem, panelCode, takenOn, performedBy, source, sourceSystem } =
      record;
    const key = JSON.stringify([
      ...["report", panel, panelCodeSystem, panelCode, takenOn?.value ?? null, performedBy],
      ...[isUserReported(source), sourceSystem ?? null],
    ]);
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups].flatMap(([key, [first, ...others]]) => {
    if (!first) return [];
    const all = [first, ...others];
    const input = {
      ...first,
      status: statusOf(all),
      sensitivity: mostSensitive(all),
      results: all.map(({ id }) => `Observation/${id}`),
    };
    const resource = buildReport(input, ref);
    const tag = isUserReported(first.source) ? [PATIENT_REPORTED] : undefined;
    return clean<DiagnosticReport>({
      ...resource,
      meta: { ...resource.meta, tag },
      id: madeId(ref.patientId, key),
    });
  });
}

/** Of the whole report, from what is known of each result in it. */
function statusOf(records: LabResult[]): DiagnosticReport["status"] {
  const all = new Set(records.map(({ status }) => status));
  const [only] = all;
  if (only && all.size === 1) return toCode(STATUS_CODE, only, "LabResult.status");
  if (all.has("registered") || all.has("preliminary")) return "partial";
  if (all.has("unknown")) return "unknown";
  if (all.has("amended") || all.has("corrected")) return "amended";
  return all.has("final") ? "final" : "unknown";
}

function mostSensitive(records: LabResult[]): SensitivityTier {
  const has = (tier: SensitivityTier) => records.some(({ sensitivity }) => sensitivity === tier);
  return has("highly_sensitive") ? "highly_sensitive" : has("sensitive") ? "sensitive" : "standard";
}

function buildReport(input: LabReportInput, ref: PatientRef): DiagnosticReport {
  const takenOn = fromPartialDate(input.takenOn);
  const { panel, panelCodeSystem, panelCode } = input;
  const profile = usProfile("us-core-diagnosticreport-lab", input.takenOn);
  return clean<DiagnosticReport>({
    resourceType: "DiagnosticReport",
    meta: toMeta(input.sensitivity, ref.region, profile),
    status: input.status,
    category: [{ coding: [{ system: SECTIONS, code: "LAB" }] }],
    code: toCodedConcept({ name: panel ?? "", codeSystem: panelCodeSystem, code: panelCode }),
    subject: patientReference(ref),
    effectiveDateTime: takenOn,
    _effectiveDateTime: takenOn ? undefined : unknownValue(),
    // When the lab sent it out. We don't ask.
    _issued: unknownValue(),
    performer: toPerformer(input.performedBy),
    result: input.results.map((reference) => ({ reference })),
  });
}

export function fromFhirLabReport(source: DiagnosticReport): Imported<LabReportInput> {
  assertResourceType(source, "DiagnosticReport");
  const { resource, wrong } = tidy(source);
  const { name, codeSystem, code } = fromTestConcept(resource.code);
  const input: LabReportInput = {
    ...{ panel: name || null, panelCodeSystem: codeSystem, panelCode: code },
    status: resource.status,
    takenOn: startOf(resource),
    performedBy: firstPerformer(resource.performer),
    sensitivity: fromMeta(resource.meta),
    results: (resource.result ?? []).flatMap(({ reference }) => cleanText(reference) ?? []),
  };
  const losses: MappingLoss[] = findLosses(resource, buildReport(input, REBUILD_REF), {
    code: [name],
  }).map((loss) =>
    // It can say what the values alone don't.
    /^DiagnosticReport\.conclusion/.test(loss.path) ? { ...loss, kind: "needs_review" } : loss,
  );
  losses.push(...wrong.map((path) => ({ path, kind: "needs_review" as const })));
  reviewWords(losses, "DiagnosticReport.code", resource.code, name);
  if (input.status === "entered-in-error") {
    losses.push({ path: "DiagnosticReport.status", kind: "entered_in_error" });
  }
  return { ...input, subjectReference: resource.subject?.reference ?? null, losses };
}

/**
 * A result with what its report says of it: the panel, and the day and the lab if the result
 * has none itself. It is as sensitive as the more sensitive of the two.
 */
export function withReport<T extends LabResultInput>(result: T, report: LabReportInput): T {
  const { panel, panelCodeSystem, panelCode } = report;
  const tiers = ["standard", "sensitive", "highly_sensitive"] as const;
  const rank = (tier: SensitivityTier) => tiers.indexOf(tier);
  const isMore = rank(report.sensitivity) > rank(result.sensitivity);
  return {
    ...{ ...result, panel, panelCodeSystem, panelCode },
    takenOn: result.takenOn ?? report.takenOn,
    performedBy: result.performedBy ?? report.performedBy,
    sensitivity: isMore ? report.sensitivity : result.sensitivity,
  };
}
