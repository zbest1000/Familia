// A weight, blood pressure or resting heart rate of one day, as a vital sign. The weight in the
// health questions is in observation.ts.

import { Reading, TEXT_LIMITS, isPartialDateValue } from "@familia/domain";

import { isPatient } from "./answers.js";
import { toPartialDate } from "./dates.js";
import {
  assertResourceType,
  clean,
  cleanText,
  fromCode,
  fromNotes,
  isOneOf,
  patientReference,
  toCode,
  toMeta,
  toNotes,
  unknownValue,
} from "./elements.js";
import { REBUILD_REF, findLosses } from "./losses.js";
import { UCUM } from "./observation.js";
import { isLocal, isPlainCoding } from "./other-codes.js";
import { UNIT_NAMES, reviewOthers } from "./strict.js";
import { tidy } from "./tidy.js";

import type { PatientRef } from "./elements.js";
import type { Imported } from "./losses.js";
import type { Measurement, MeasurementKind } from "@familia/domain";
import type { CodeableConcept, Coding, Observation, ObservationComponent, Quantity } from "fhir/r4";

const LOINC = "http://loinc.org";
const CATEGORIES = "http://terminology.hl7.org/CodeSystem/observation-category";

type Vital = { codes: readonly string[]; text: string; names: readonly string[] };

const KINDS: Record<MeasurementKind, Vital & { profile: string }> = {
  weight: {
    codes: ["29463-7"],
    text: "Body weight",
    names: ["body weight", "body weight measured", "weight"],
    profile: "us-core-body-weight",
  },
  blood_pressure: {
    codes: ["85354-9"],
    text: "Blood pressure",
    names: [
      ...["blood pressure", "blood pressure panel with all children optional"],
      ...["blood pressure systolic and diastolic", "blood pressure systolic & diastolic"],
    ],
    profile: "us-core-blood-pressure",
  },
  heart_rate: {
    // US Core asks for the first, which is any heart rate. The second one says that it is at rest.
    codes: ["8867-4", "40443-4"],
    text: "Resting heart rate",
    names: ["heart rate --resting", "resting heart rate", "heart rate resting"],
    profile: "us-core-heart-rate",
  },
};
const RESTING = "40443-4";

const PARTS: Record<"systolic" | "diastolic", Vital> = {
  systolic: {
    codes: ["8480-6"],
    text: "Systolic blood pressure",
    names: ["systolic blood pressure", "systolic"],
  },
  diastolic: {
    codes: ["8462-4"],
    text: "Diastolic blood pressure",
    names: ["diastolic blood pressure", "diastolic"],
  },
};

const WEIGHT_UNITS = { kg: "kg", lb: "[lb_av]" } as const;
const MMHG = { unit: "mmHg", system: UCUM, code: "mm[Hg]" } as const;
const PER_MINUTE = { unit: "/min", system: UCUM, code: "/min" } as const;

const NAMES_OF_UNIT: Readonly<Record<string, readonly string[]>> = {
  ...UNIT_NAMES,
  "mm[Hg]": ["mm[Hg]", "mmHg", "mm Hg", "millimeter of mercury", "millimeters of mercury"],
  "/min": ["/min", "beats/minute", "beats/min", "beats per minute", "bpm", "per minute"],
};

type Said = Pick<Measurement, "reading" | "notes"> & { measuredOn: string | null };

export function toFhirMeasurement(measurement: Measurement, ref: PatientRef): Observation {
  const { id, source } = measurement;
  // Measured by the person themselves, or by someone that we don't know.
  const performer = source === "manual" ? [patientReference(ref)] : undefined;
  return clean({ ...build(measurement, ref), performer, id });
}

function build({ reading, measuredOn, notes }: Said, ref: PatientRef): Observation {
  if (measuredOn !== null && !isPartialDateValue(measuredOn, "day")) {
    throw new RangeError("not a day");
  }
  const { profile, ...vital } = toCode(KINDS, reading.kind, "Measurement.kind");
  return clean<Observation>({
    resourceType: "Observation",
    meta: toMeta("standard", ref.region, profile),
    status: "final",
    category: [{ coding: [{ system: CATEGORIES, code: "vital-signs" }] }],
    code: toConcept(vital),
    subject: patientReference(ref),
    effectiveDateTime: measuredOn ?? undefined,
    _effectiveDateTime: measuredOn ? undefined : unknownValue(),
    note: toNotes(notes),
    ...toValue(reading),
  });
}

const toConcept = ({ codes, text }: Vital): CodeableConcept => ({
  coding: codes.map((code) => ({ system: LOINC, code })),
  text,
});

/** As typed. A conversion would add digits that nobody gave. */
function toValue(reading: Reading): Partial<Observation> {
  if (reading.kind === "weight") {
    const { value, unit } = reading.typed;
    const code = toCode(WEIGHT_UNITS, unit, "unit");
    return { valueQuantity: { value, unit, system: UCUM, code } };
  }
  if (reading.kind === "heart_rate") {
    return { valueQuantity: { value: reading.perMinute, ...PER_MINUTE } };
  }
  const { systolic, diastolic } = reading;
  return {
    component: [
      { code: toConcept(PARTS.systolic), valueQuantity: { value: systolic, ...MMHG } },
      { code: toConcept(PARTS.diastolic), valueQuantity: { value: diastolic, ...MMHG } },
    ],
  };
}

export type ImportedMeasurement = Imported<{
  /** Null if we could not have it: too high, in another unit, or "less than". */
  reading: Reading | null;
  /** Null if the resource does not say the day. */
  measuredOn: string | null;
  notes: string | null;
}>;

/** When exactly and where it was written down, and by whom. A privacy label is not among it. */
const HARMLESS = [
  ...["effectiveDateTime", "_effectiveDateTime", "effectivePeriod", "effectiveInstant", "issued"],
  ...["identifier", "encounter", "basedOn", "partOf", "performer", "category"],
];

/**
 * What the observation measured. Whatever else it says and we don't keep is in the losses, also
 * that a value is "high": the app says that of none.
 */
export function fromFhirMeasurement(source: Observation): ImportedMeasurement {
  assertResourceType(source, "Observation");
  const { resource, wrong } = tidy(source);
  const kind = kindOf(resource.code);
  const { data: reading = null } = Reading.safeParse(kind && read(kind, resource));
  const day = toPartialDate(resource.effectiveDateTime);
  const measuredOn = day?.precision === "day" ? day.value : null;
  const words = fromNotes(resource.note);
  // Not cut off: half a note can say something else.
  const notes = words && words.length <= TEXT_LIMITS.recordNote ? words : null;

  const rebuilt = reading && {
    ...build({ reading, measuredOn, notes }, REBUILD_REF),
    // Whom a receiver would call the patient has another name here.
    performer: isPatient(resource.performer?.[0], resource.subject)
      ? resource.performer?.slice(0, 1)
      : undefined,
  };
  const texts = { note: notes ? resource.note?.map(({ text }) => text) : undefined };
  const losses = findLosses(resource, rebuilt ?? {}, texts);
  if (kind && reading) {
    const names = namesFor(kind, resource);
    reviewOthers(losses, resource, {
      fields: HARMLESS,
      names,
      isFine: (path, value) => {
        // Of the whole, or of one of the two numbers.
        const [, concept = ""] = /^((?:component\[\d+\]\.)?code)\.coding\[\d+\]$/.exec(path) ?? [];
        // eslint-disable-next-line security/detect-object-injection -- a path that we matched
        return isSame(value as Coding, names[concept] ?? []);
      },
    });
    losses.push(...wrong.map((path) => ({ path, kind: "needs_review" as const })));
    // It can be after running, and we would call it a resting one.
    if (kind === "heart_rate" && !saysResting(resource.code)) {
      losses.push({ path: "Observation.code", kind: "needs_review" });
    }
  } else {
    losses.push({ path: "Observation", kind: kind ? "needs_review" : "missing" });
  }
  if (!measuredOn) losses.push({ path: "Observation.effectiveDateTime", kind: "missing" });
  if (resource.status === "entered-in-error") {
    losses.push({ path: "Observation.status", kind: "entered_in_error" });
  }
  const subjectReference = resource.subject?.reference ?? null;
  return { reading, measuredOn, notes, subjectReference, losses };
}

const kindOf = (concept: CodeableConcept | undefined): MeasurementKind | undefined =>
  (Object.keys(KINDS) as MeasurementKind[]).find((kind) =>
    isAbout(concept, toCode(KINDS, kind, "Measurement.kind")),
  );

const isAbout = (concept: CodeableConcept | undefined, { codes }: Vital): boolean =>
  (concept?.coding ?? []).some(
    ({ system, code }) => system === LOINC && code !== undefined && codes.includes(code),
  );

const saysResting = (concept: CodeableConcept | undefined): boolean =>
  (concept?.coding ?? []).some(({ system, code }) => system === LOINC && code === RESTING);

function read(kind: MeasurementKind, { valueQuantity, component = [] }: Observation): unknown {
  if (kind === "weight") {
    const units: Record<string, string> = { kg: "kg", "[lb_av]": "lb" };
    const unit = fromCode(units, valueQuantity?.code);
    return { kind, typed: { value: amountIn(valueQuantity, valueQuantity?.code), unit } };
  }
  if (kind === "heart_rate") return { kind, perMinute: amountIn(valueQuantity, PER_MINUTE.code) };
  const part = (vital: Vital) =>
    amountIn(component.find(({ code }) => isAbout(code, vital))?.valueQuantity, MMHG.code);
  return { kind, systolic: part(PARTS.systolic), diastolic: part(PARTS.diastolic) };
}

/** The number, if it is one in this unit. A "less than" is none. */
function amountIn(quantity: Quantity | undefined, unit: string | undefined): number | undefined {
  const isIn = quantity?.system === UCUM && quantity.code === unit && !quantity.comparator;
  return isIn ? quantity.value : undefined;
}

/** A plain "heart rate" stands beside the general code, which asks for a look by itself. */
const kindNames = (kind: MeasurementKind): readonly string[] => [
  ...toCode(KINDS, kind, "Measurement.kind").names,
  ...(kind === "heart_rate" ? ["heart rate"] : []),
];

/** Which words may stand beside the codes and units. */
function namesFor(kind: MeasurementKind, resource: Observation) {
  const parts = (resource.component ?? []).map(
    ({ code, valueQuantity }: ObservationComponent, i) => {
      const part = Object.values(PARTS).find((vital) => isAbout(code, vital));
      return {
        [`component[${i}].code`]: part?.names,
        [`component[${i}].valueQuantity.unit`]: fromCode(NAMES_OF_UNIT, valueQuantity?.code),
      };
    },
  );
  return {
    code: kindNames(kind),
    "valueQuantity.unit": fromCode(NAMES_OF_UNIT, resource.valueQuantity?.code),
    ...Object.assign({}, ...parts),
  } as Record<string, readonly string[] | undefined>;
}

/** A second code for the same. Without words, only a system's own code passes. */
function isSame(coding: Coding, names: readonly string[]): boolean {
  const { display } = coding;
  const hasWords = cleanText(display) !== undefined;
  return isPlainCoding(coding) && (hasWords ? isOneOf(display ?? "", names) : isLocal(coding));
}
