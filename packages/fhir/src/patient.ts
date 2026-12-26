import { fromPartialDate, fromTimestamp, toPartialDate, toTimestamp } from "./dates.js";
import {
  DATA_ABSENT_REASON_CODES,
  IS_US,
  assertResourceType,
  clean,
  cleanText,
  codeIn,
  conceptText,
  joinTexts,
  originalText,
  readOriginalText,
  textConcept,
  toCode,
  toMeta,
  unknownValue,
  usCoreUrl,
} from "./elements.js";
import { findLosses } from "./losses.js";

import type { PatientRef, Region } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { Profile, User } from "@familia/domain";
import type { CodeableConcept, ContactPoint, Extension, HumanName, Patient } from "fhir/r4";

/**
 * Who the records are about. For the user's own profile this comes from the
 * account; for a profile without an account, from its display name and dates.
 */
export type PatientInput = {
  firstName: string | null;
  lastName: string | null;
  displayName: string | null;
  dateOfBirth: User["dateOfBirth"];
  sexAtBirth: User["sexAtBirth"];
  genderIdentity: User["genderIdentity"];
  email: User["email"];
  phone: User["phone"];
  primaryLanguage: string | null;
  deceasedAt: Profile["deceasedAt"];
};

const LANGUAGE = "urn:ietf:bcp:47";
const BIRTH_SEX = usCoreUrl("us-core-birthsex");
const GENDER_IDENTITY = usCoreUrl("us-core-genderIdentity");

// HL7's own extensions, for use outside the US.
const RECORDED_SEX = "http://hl7.org/fhir/StructureDefinition/individual-recordedSexOrGender";
const INTERNATIONAL_GENDER_IDENTITY =
  "http://hl7.org/fhir/StructureDefinition/individual-genderIdentity";
const LOINC = "http://loinc.org";
const SEX_ASSIGNED_AT_BIRTH = "76689-9";
const ADMINISTRATIVE_GENDER = "http://hl7.org/fhir/administrative-gender";

type SexAtBirth = NonNullable<User["sexAtBirth"]>;

// US Core has no code for two of our answers. The user's own answer goes with
// the nearest general code, so it is not lost.
const BIRTH_SEX_CODE: Record<SexAtBirth, { code: string; answer?: string }> = {
  female: { code: "F" },
  male: { code: "M" },
  intersex: { code: "OTH", answer: "Intersex" },
  unknown: { code: "UNK" },
  prefer_not_to_say: { code: "UNK", answer: "Prefer not to say" },
};

const RECORDED_SEX_VALUE: Record<SexAtBirth, CodeableConcept> = {
  female: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "female" }] },
  male: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "male" }] },
  intersex: { text: "Intersex" },
  unknown: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "unknown" }] },
  prefer_not_to_say: { coding: [{ system: DATA_ABSENT_REASON_CODES, code: "asked-declined" }] },
};

export function toFhirPatient(input: PatientInput, ref: PatientRef): Patient {
  return clean({
    ...build(input, ref.region),
    id: ref.patientId,
    identifier: [{ system: "urn:ietf:rfc:3986", value: `urn:uuid:${ref.patientId}` }],
  });
}

function build(input: PatientInput, region: Region): Patient {
  const given = cleanText(input.firstName);
  const family = cleanText(input.lastName);
  const language = cleanText(input.primaryLanguage)?.trim();
  return clean<Patient>({
    resourceType: "Patient",
    meta: toMeta("standard", region, "us-core-patient"),
    extension: toCode(IS_US, region, "region")
      ? toUsExtensions(input)
      : toInternationalExtensions(input),
    name: [
      {
        extension: given || family ? undefined : unknownValue().extension,
        text: cleanText(input.displayName),
        family,
        given: given ? [given] : undefined,
      },
    ],
    telecom: [...toTelecom("email", input.email), ...toTelecom("phone", input.phone)],
    // Required, and about administrative records rather than sex at birth. We
    // do not ask for it, so we do not fill it in from the other two answers.
    gender: "unknown",
    birthDate: input.dateOfBirth
      ? fromPartialDate({ value: input.dateOfBirth, precision: "day" })
      : undefined,
    deceasedDateTime: input.deceasedAt ? toDeceased(input.deceasedAt) : undefined,
    communication: language
      ? [{ language: { coding: [{ system: LANGUAGE, code: language }] } }]
      : undefined,
  });
}

function toDeceased(value: string): string {
  return toPartialDate(value) && !toTimestamp(value) ? value : fromTimestamp(value);
}

function toTelecom(system: "email" | "phone", contact: string | null): ContactPoint[] {
  const value = cleanText(contact);
  return value ? [{ system, value }] : [];
}

function toUsExtensions({ sexAtBirth, genderIdentity }: PatientInput): Extension[] {
  const extensions: Extension[] = [];
  if (sexAtBirth) {
    const { code, answer } = toCode(BIRTH_SEX_CODE, sexAtBirth, "User.sexAtBirth");
    extensions.push({
      url: BIRTH_SEX,
      valueCode: code,
      _valueCode: answer ? { extension: [originalText(answer)] } : undefined,
    });
  }
  const identity = textConcept(genderIdentity);
  if (identity) extensions.push({ url: GENDER_IDENTITY, valueCodeableConcept: identity });
  return extensions;
}

function toInternationalExtensions({ sexAtBirth, genderIdentity }: PatientInput): Extension[] {
  const extensions: Extension[] = [];
  if (sexAtBirth) {
    const value = toCode(RECORDED_SEX_VALUE, sexAtBirth, "User.sexAtBirth");
    extensions.push({
      url: RECORDED_SEX,
      extension: [
        { url: "value", valueCodeableConcept: value },
        {
          url: "type",
          valueCodeableConcept: { coding: [{ system: LOINC, code: SEX_ASSIGNED_AT_BIRTH }] },
        },
      ],
    });
  }
  const identity = textConcept(genderIdentity);
  if (identity) {
    extensions.push({
      url: INTERNATIONAL_GENDER_IDENTITY,
      extension: [{ url: "value", valueCodeableConcept: identity }],
    });
  }
  return extensions;
}

export function fromFhirPatient(resource: Patient): Imported<PatientInput> {
  assertResourceType(resource, "Patient");
  const name = chooseName(resource.name);
  const contact = (system: ContactPoint["system"]) =>
    cleanText(resource.telecom?.find((t) => t.system === system && t.use !== "old")?.value) ?? null;
  const birthDate = toPartialDate(resource.birthDate);
  const language = (
    resource.communication?.find((c) => c.preferred) ?? resource.communication?.[0]
  )?.language.coding?.find((c) => c.system === LANGUAGE)?.code;
  const deceased = resource.deceasedDateTime;

  const input: PatientInput = {
    firstName: joinTexts(name?.given ?? [], " "),
    lastName: cleanText(name?.family) ?? null,
    displayName: cleanText(name?.text) ?? null,
    // The account stores a full date only. A birth year alone is not turned into one.
    dateOfBirth: birthDate?.precision === "day" ? birthDate.value : null,
    sexAtBirth: readBirthSex(resource),
    genderIdentity: readGenderIdentity(resource),
    email: contact("email"),
    phone: contact("phone"),
    primaryLanguage: language ?? null,
    deceasedAt: toPartialDate(deceased) ? (deceased ?? null) : null,
  };

  // Either form of the extensions may come in, or both.
  const rebuilt = {
    ...build(input, "us"),
    extension: [...toUsExtensions(input), ...toInternationalExtensions(input)],
  };
  // The importer matches people itself, so identifiers are not a loss.
  const { identifier: _identifier, ...compared } = resource;
  const losses: MappingLoss[] = findLosses(compared, rebuilt, { name: name?.given });
  // The person did answer; we could not read the answer.
  const recorded = findRecordedSex(resource);
  if (recorded && !matchRecordedSex(recorded)) {
    const path = `Patient.extension[${resource.extension?.indexOf(recorded)}]`;
    for (const loss of losses) if (loss.path.startsWith(path)) loss.kind = "needs_review";
  }
  if (!input.firstName && !input.lastName && !input.displayName) {
    losses.push({ path: "Patient.name", kind: "missing" });
  }
  const subjectReference = resource.id ? `Patient/${resource.id}` : null;
  return { ...input, subjectReference, losses };
}

function chooseName(names: HumanName[] | undefined): HumanName | undefined {
  return (
    names?.find((n) => n.use === "official") ??
    names?.find((n) => n.use === "usual") ??
    names?.find((n) => n.use !== "old" && n.use !== "maiden")
  );
}

function readBirthSex(resource: Patient): User["sexAtBirth"] {
  const extension = resource.extension?.find((e) => e.url === BIRTH_SEX);
  if (!extension) return readRecordedSex(resource);
  const answer = readOriginalText(extension._valueCode);
  const match = Object.entries(BIRTH_SEX_CODE).find(
    ([, mapped]) => mapped.code === extension.valueCode && mapped.answer === answer,
  );
  return (match?.[0] as SexAtBirth | undefined) ?? "unknown";
}

function readRecordedSex(resource: Patient): User["sexAtBirth"] {
  const recorded = findRecordedSex(resource);
  return recorded ? (matchRecordedSex(recorded) ?? "unknown") : null;
}

function findRecordedSex(resource: Patient): Extension | undefined {
  return resource.extension?.find(
    (e) =>
      e.url === RECORDED_SEX && codeIn(readConcept(e, "type"), LOINC) === SEX_ASSIGNED_AT_BIRTH,
  );
}

function matchRecordedSex(recorded: Extension): SexAtBirth | undefined {
  const value = readConcept(recorded, "value");
  const match = Object.entries(RECORDED_SEX_VALUE).find(([, mapped]) => {
    const coding = mapped.coding?.[0];
    return coding?.system
      ? codeIn(value, coding.system) === coding.code
      : value?.text === mapped.text;
  });
  return match?.[0] as SexAtBirth | undefined;
}

function readConcept(extension: Extension, url: string): CodeableConcept | undefined {
  return extension.extension?.find((e) => e.url === url)?.valueCodeableConcept;
}

function readGenderIdentity(resource: Patient): string | null {
  const find = (url: string) => resource.extension?.find((e) => e.url === url);
  return (
    conceptText(find(GENDER_IDENTITY)?.valueCodeableConcept) ??
    conceptText(
      find(INTERNATIONAL_GENDER_IDENTITY)?.extension?.find((e) => e.url === "value")
        ?.valueCodeableConcept,
    )
  );
}
