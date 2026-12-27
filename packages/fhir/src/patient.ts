import { fromPartialDate, fromTimestamp, toPartialDate, toTimestamp } from "./dates.js";
import { castsDoubt } from "./doubt.js";
import {
  DATA_ABSENT_REASON_CODES,
  IS_US,
  assertResourceType,
  clean,
  cleanText,
  codeIn,
  conceptText,
  inPlainWords,
  joinTexts,
  originalText,
  readOriginalText,
  textConcept,
  toCode,
  toMeta,
  unknownValue,
  usCoreUrl,
} from "./elements.js";
import { findLosses, reportLoss } from "./losses.js";

import type { PatientRef, Region } from "./elements.js";
import type { Imported, MappingLoss } from "./losses.js";
import type { Profile, User } from "@familia/domain";
import type { CodeableConcept, Coding, ContactPoint, Extension, HumanName, Patient } from "fhir/r4";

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
  /** They would rather not say. Then genderIdentity is null. */
  genderDeclined: User["genderDeclined"];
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

/** Someone was asked, and would rather not say. */
const DECLINED: CodeableConcept = {
  coding: [{ system: DATA_ABSENT_REASON_CODES, code: "asked-declined" }],
};

const RECORDED_SEX_VALUE: Record<SexAtBirth, CodeableConcept> = {
  female: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "female" }] },
  male: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "male" }] },
  intersex: { text: "Intersex" },
  unknown: { coding: [{ system: ADMINISTRATIVE_GENDER, code: "unknown" }] },
  prefer_not_to_say: DECLINED,
};

// Words that name an answer in a text or display beside a code.
const SEX_WORDS: Record<SexAtBirth, string[]> = {
  female: ["female", "f"],
  male: ["male", "m"],
  intersex: ["intersex"],
  unknown: ["unknown", "unk"],
  prefer_not_to_say: ["prefer not to say", "asked but declined", "asked declined"],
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

function toGender({
  genderIdentity,
  genderDeclined,
}: Pick<PatientInput, "genderIdentity" | "genderDeclined">): CodeableConcept | undefined {
  return genderDeclined ? DECLINED : textConcept(genderIdentity);
}

function toUsExtensions({ sexAtBirth, ...gender }: PatientInput): Extension[] {
  const extensions: Extension[] = [];
  if (sexAtBirth) {
    const { code, answer } = toCode(BIRTH_SEX_CODE, sexAtBirth, "User.sexAtBirth");
    extensions.push({
      url: BIRTH_SEX,
      valueCode: code,
      _valueCode: answer ? { extension: [originalText(answer)] } : undefined,
    });
  }
  const identity = toGender(gender);
  if (identity) extensions.push({ url: GENDER_IDENTITY, valueCodeableConcept: identity });
  return extensions;
}

function toInternationalExtensions({ sexAtBirth, ...gender }: PatientInput): Extension[] {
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
  const identity = toGender(gender);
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

  const sexReadings = readSexAtBirth(resource);
  const chosenSex =
    sexReadings.find((r) => r.sex && r.url === BIRTH_SEX) ?? sexReadings.find((r) => r.sex);

  const genders = readGenders(resource);
  const chosenGender = genders.find((g) => g.url === GENDER_IDENTITY) ?? genders[0];

  const input: PatientInput = {
    firstName: joinTexts(name?.given ?? [], " "),
    lastName: cleanText(name?.family) ?? null,
    displayName: cleanText(name?.text) ?? null,
    // The account stores a full date only. A birth year alone is not turned into one.
    dateOfBirth: birthDate?.precision === "day" ? birthDate.value : null,
    sexAtBirth: chosenSex?.sex ?? null,
    genderIdentity: chosenGender?.words ?? null,
    genderDeclined: chosenGender?.isDeclined ?? false,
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
  for (const { index, sex, isDoubtful } of sexReadings) {
    const path = `Patient.extension[${index}]`;
    if (!sex) reportLoss(losses, path, "dropped");
    else if (isDoubtful || sex !== chosenSex?.sex) reportLoss(losses, path, "needs_review");
  }
  for (const { index, isDeclined, isDoubtful } of genders) {
    if (isDoubtful || isDeclined !== input.genderDeclined) {
      reportLoss(losses, `Patient.extension[${index}]`, "needs_review");
    }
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

type SexReading = {
  /** Null when the extension holds no value. */
  sex: SexAtBirth | null;
  /** The value is not one we know, or its parts contradict each other. */
  isDoubtful: boolean;
};

const UNREADABLE: SexReading = { sex: "unknown", isDoubtful: true };
const NO_VALUE: SexReading = { sex: null, isDoubtful: false };

function readSexAtBirth(resource: Patient): Array<SexReading & { index: number; url: string }> {
  return (resource.extension ?? []).flatMap((extension, index) => {
    const { url } = extension;
    if (url === BIRTH_SEX) return { ...readBirthSex(extension), index, url };
    const type = codeIn(readConcept(extension, "type"), LOINC);
    const isRecordedSex = url === RECORDED_SEX && type === SEX_ASSIGNED_AT_BIRTH;
    return isRecordedSex ? { ...readRecordedSex(extension), index, url } : [];
  });
}

function readBirthSex({ valueCode, _valueCode }: Extension): SexReading {
  if (!valueCode && !_valueCode) return NO_VALUE;
  const answer = readOriginalText(_valueCode);
  const match = Object.entries(BIRTH_SEX_CODE).find(
    ([, mapped]) => mapped.code === valueCode && mapped.answer === answer,
  );
  return match ? { sex: match[0] as SexAtBirth, isDoubtful: false } : UNREADABLE;
}

function readRecordedSex(extension: Extension): SexReading {
  if (!extension.extension?.some((e) => e.url === "value")) return NO_VALUE;
  const value = readConcept(extension, "value");
  const codings = value?.coding ?? [];
  if (codings.length === 0) {
    const isIntersex = value?.text === RECORDED_SEX_VALUE.intersex.text;
    return isIntersex ? { sex: "intersex", isDoubtful: false } : UNREADABLE;
  }

  // A code decides. Words beside it can only confirm it or cast doubt on it.
  const answers = codings.flatMap(({ system, code }) =>
    Object.entries(RECORDED_SEX_VALUE)
      .filter(([, mapped]) => mapped.coding?.some((c) => c.system === system && c.code === code))
      .map(([sex]) => sex as SexAtBirth),
  );
  const sex = answers[0];
  if (!sex) return UNREADABLE;
  const own = toCode(SEX_WORDS, sex, "User.sexAtBirth");
  const known = Object.values(SEX_WORDS).flat();
  // Every coding must give this same answer; one we do not map might not.
  const isAgreed = answers.length === codings.length && answers.every((answer) => answer === sex);
  const isContradicted = [value?.text, ...codings.map((c) => c.display)].some((words) =>
    castsDoubt(words, own, known),
  );
  return { sex, isDoubtful: isContradicted || !isAgreed };
}

function readConcept(extension: Extension, url: string): CodeableConcept | undefined {
  return extension.extension?.find((e) => e.url === url)?.valueCodeableConcept;
}

type GenderReading = {
  /** In their own words. Null when they would rather not say. */
  words: string | null;
  isDeclined: boolean;
  /** There is something else beside the code for "rather not say". */
  isDoubtful: boolean;
};

/** Each extension that holds an answer. */
function readGenders(resource: Patient): Array<GenderReading & { index: number; url: string }> {
  return (resource.extension ?? []).flatMap((extension, index) => {
    const { url } = extension;
    if (url !== GENDER_IDENTITY && url !== INTERNATIONAL_GENDER_IDENTITY) return [];
    const reading = readGender(
      url === GENDER_IDENTITY ? extension.valueCodeableConcept : readConcept(extension, "value"),
    );
    return reading.isDeclined || reading.words ? { ...reading, index, url } : [];
  });
}

function readGender(concept: CodeableConcept | undefined): GenderReading {
  const codings = concept?.coding ?? [];
  const declines = ({ system, code }: Coding) =>
    system === DATA_ABSENT_REASON_CODES && code === "asked-declined";
  if (!codings.some(declines)) {
    return { words: conceptText(concept), isDeclined: false, isDoubtful: false };
  }
  // As with sex at birth, the code decides and words beside it can only confirm it.
  const saysTheSame = (words: string | undefined) =>
    !cleanText(words) || SEX_WORDS.prefer_not_to_say.includes(inPlainWords(words));
  const isConfirmed =
    codings.every((coding) => declines(coding) && saysTheSame(coding.display)) &&
    saysTheSame(concept?.text);
  return { words: null, isDeclined: true, isDoubtful: !isConfirmed };
}
