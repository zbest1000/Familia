# @familia/fhir

Converts health records to and from HL7 FHIR R4 (4.0.1), for the US (US Core 6.1.0) or any other country (plain R4). Pure functions: no database, network or clock.

| Record      | FHIR resource         | Functions                                    |
| ----------- | --------------------- | -------------------------------------------- |
| Profile     | Patient               | `toFhirPatient`, `fromFhirPatient`           |
| Condition   | Condition             | `toFhirCondition`, `fromFhirCondition`       |
| Medication  | MedicationStatement   | `toFhirMedication`, `fromFhirMedication`     |
| Allergy     | AllergyIntolerance    | `toFhirAllergy`, `fromFhirAllergy`           |
| Vaccine     | Immunization          | `toFhirImmunization`, `fromFhirImmunization` |
| Visit       | Encounter             | `toFhirEncounter`, `fromFhirEncounter`       |
| Check-in    | QuestionnaireResponse | `toFhirCheckIn`, `fromFhirCheckIn`           |
| All of them | Bundle (`collection`) | `toBundle`                                   |

## Region

Every export needs a `region`: `toFhirCondition(record, { patientId, region })` and `toBundle({ patientId, region, ... })`. There is no default.

|                 | `"us"`                                 | `"international"`                                        |
| --------------- | -------------------------------------- | -------------------------------------------------------- |
| Profiles        | US Core, where one exists for the type | None                                                     |
| Sex at birth    | `us-core-birthsex`                     | HL7 `individual-recordedSexOrGender`, type LOINC 76689-9 |
| Gender identity | `us-core-genderIdentity`               | HL7 `individual-genderIdentity`                          |

"International" does not claim any country's own profile. Imports read both forms.

The API takes its region from one constant, `apps/api/src/health-records/fhir-region.ts`.

## Before an importer saves a record

Each `fromFhir` result is the record plus `subjectReference` and `losses`. Take those two off before saving: `const { losses, subjectReference, ...input } = fromFhirCondition(resource)`.

1. **Compare `subjectReference`** with the patient being imported, for example `"Patient/123"`. This package cannot know who that is. Refuse the record if it differs, and hold it for a person if it is null. Servers may send a full URL, so resolve it first.
2. **Hold a record with any `needs_review` loss** until a person has seen the original. Something that changes its meaning was not kept: a `modifierExtension` (we recognise none, so always hold these), `implicitRules`, a status code we could not keep, or words beside it that say something else, say no ("not", "no longer", "ruled out") or hold a question mark, a name denied or doubted in one place and not in another (see below), a severity whose words or second code name another one, an extra dose or dosage, a dose or route in the prescription that the statement lacks or gives differently, dose limits, rates and instructions, "as needed" or the timing of a dose, a "less than" on a dose, a prescription that says "do not take" or is only a plan, a sex at birth that we do not know, that contradicts itself or that has a second code we do not know, text that says more than the fields, or a contained resource about another patient.
3. **Do not save a record with an `entered_in_error` loss** as a normal one. The source has withdrawn it.

### Names that disagree

A record keeps one name. `src/doubt.ts` compares it with the other texts and displays of the same condition, allergy, reaction, vaccine, medicine or reason. If the words differ and either side holds a denial or a doubt ("no", "without", "ruled out", "negative", "suspected", "history of", "exposure to", "NKDA", a question mark and more), it asks for a review. The rule is blunt on purpose: asking too often is acceptable, missing a denial is not.

Only these stay quiet:

- the same words on both sides, apart from case, punctuation, plurals and a SNOMED CT ending such as "(disorder)";
- "not otherwise specified", "NOS", "not elsewhere classified", "NEC" and "unspecified";
- "non-" as part of a word, if the other name does not have that word, or has it with "non" too: "Non-Hodgkin lymphoma" beside "NHL";
- "without ..." or "with no ..." after a term that has every word of the other name: "Type 2 diabetes mellitus without complications" beside "Type 2 diabetes";
- "no." before a digit.

A word and its opposite always ask: "non-Hodgkin" beside "Hodgkin", "nonallergic" beside "allergy", "atypical" beside "typical", "inactive" beside "active". Only the prefixes in `namesOpposite` are known, so "hypothyroidism" beside "hyperthyroidism" is not noticed. "Non" as a word of its own asks, unless the other name has the same word with "non".

So some published names ask although they agree, for example "Td (adult), not adsorbed", "Encounter for observation for suspected condition ruled out", "Epilepsy, not intractable" or "HER2-negative carcinoma" beside a shorter name, and so do two wordings of one denial. We accept that. A visit whose type is not in our list keeps no name, so any such word in it asks.

This reads English only. A name with no other words beside it, only a code, is kept as it is and not reviewed.

### Severity, dose and route

- A severity asks when its words or a second code name another one than we keep, also when only words name it. For an allergy, the words of every reaction count: "severe hives" beside `mild`, or "anaphylaxis" beside `severe`. This includes what a person typed, so our own export of such a record asks too.
- A dosage asks when its text gives another amount than its coded dose: "20 mg total" beside 10 mg. Tablets beside milligrams cannot be compared.
- A route asks when its codes or words name two routes, or differ from the prescription inside.

## Rules

- **Nothing is made up.** A date known only as "2019" stays "2019". An unknown value is left out, or marked unknown the way FHIR defines.
- **Everything the user entered survives** export and import, apart from the exceptions below.
- **Imports show what they lost.** Every `fromFhir` result has a `losses` list with the path of each element that was dropped, changed or missing. It holds paths only, never health content.
- **Visit times known only to the year, month or day** are stored as midnight UTC on the first day of it (see `VisitTimePrecision` in `@familia/domain`). Any other value throws, because converting between time zones could move the visit to another day.
- A value that our types do not allow throws in `toFhir`: an unknown status, a score outside 1 to 10, a timestamp without an offset.
- No private extensions. The HL7 validator rejects those it does not know.

## Where a value goes when FHIR has no field for it

| Value                                                 | In FHIR                                                  |
| ----------------------------------------------------- | -------------------------------------------------------- |
| Condition resolved date, when still active or unknown | A note with the id `resolved-date`                       |
| End date that is not certainly after the start date   | HL7 `originalText` extension on the period's end         |
| Code system that is not a URI                         | HL7 `originalText` extension on the coding's system      |
| Medication prescriber and pharmacy                    | Contained MedicationRequest and MedicationDispense       |
| Medication generic name                               | A second coding with only a display name                 |
| Allergy severity "anaphylaxis"                        | Severity `severe` and the SNOMED CT code for anaphylaxis |
| Visit notes                                           | HL7 `note` extension                                     |
| Sensitivity                                           | Confidentiality label in `meta.security`                 |

## Exceptions

- A condition or allergy marked entered in error loses its status, because FHIR forbids one there.
- Blank text comes back empty. Control characters and unusual spaces become plain spaces.
- FHIR has no code for an allergy or vaccine whose status is unknown. Ours are exported with a data-absent-reason instead. The JSON schema accepts that; the HL7 validator reports an error. It happens only when an imported record had no usable status.
- An allergy of type "other" has no FHIR category. It comes back as "other", with the category listed as missing.
- A medication with no dose anywhere has nothing to compare, so it needs no review. A dosage without a dose does when the prescription inside gives one.
- Patient does not carry blood type, units, time zone or privacy settings.

## HL7 validator

CI runs HL7's own validator on two synthetic bundles, made by `tests/sample-bundles.ts`: `pnpm --filter @familia/fhir sample-bundles <folder>`. They hold every status and kind of date, except the two unknown statuses above. See the "FHIR validator" job in `.github/workflows/ci.yml` for the command.
