import { fromPartialDate, fromTimestamp, toPartialDate, toTimestamp } from "./dates.js";
import {
  assertResourceType,
  clean,
  cleanText,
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

import type { PatientRef } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { Profile, User } from "@familia/domain";
import type { ContactPoint, Extension, HumanName, Patient } from "fhir/r4";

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

export function toFhirPatient(input: PatientInput, ref: PatientRef): Patient {
  return clean({
    ...build(input),
    id: ref.patientId,
    identifier: [{ system: "urn:ietf:rfc:3986", value: `urn:uuid:${ref.patientId}` }],
  });
}

function build(input: PatientInput): Patient {
  const given = cleanText(input.firstName);
  const family = cleanText(input.lastName);
  const language = cleanText(input.primaryLanguage)?.trim();
  return clean<Patient>({
    resourceType: "Patient",
    meta: toMeta("standard", "us-core-patient"),
    extension: [...toBirthSex(input.sexAtBirth), ...toGenderIdentity(input.genderIdentity)],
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

function toBirthSex(sex: User["sexAtBirth"]): Extension[] {
  if (!sex) return [];
  const { code, answer } = toCode(BIRTH_SEX_CODE, sex, "User.sexAtBirth");
  return [
    {
      url: BIRTH_SEX,
      valueCode: code,
      _valueCode: answer ? { extension: [originalText(answer)] } : undefined,
    },
  ];
}

function toGenderIdentity(identity: string | null): Extension[] {
  const valueCodeableConcept = textConcept(identity);
  return valueCodeableConcept ? [{ url: GENDER_IDENTITY, valueCodeableConcept }] : [];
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
    genderIdentity: conceptText(
      resource.extension?.find((e) => e.url === GENDER_IDENTITY)?.valueCodeableConcept,
    ),
    email: contact("email"),
    phone: contact("phone"),
    primaryLanguage: language ?? null,
    deceasedAt: toPartialDate(deceased) ? (deceased ?? null) : null,
  };

  // The importer matches people itself, so identifiers are not a loss.
  const { identifier: _identifier, ...compared } = resource;
  const losses: MappingLoss[] = findLosses(compared, build(input), name?.given);
  if (!input.firstName && !input.lastName && !input.displayName) {
    losses.push({ path: "Patient.name", kind: "missing" });
  }
  return { ...input, losses };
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
  if (!extension) return null;
  const answer = readOriginalText(extension._valueCode);
  const match = Object.entries(BIRTH_SEX_CODE).find(
    ([, mapped]) => mapped.code === extension.valueCode && mapped.answer === answer,
  );
  return (match?.[0] as SexAtBirth | undefined) ?? "unknown";
}
