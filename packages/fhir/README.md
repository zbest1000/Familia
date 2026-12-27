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

Someone who would rather not say gets the code `asked-declined` for either answer. In the US form, sex at birth has no such code: it is `UNK` with our own words. No answer is left out.

"International" does not claim any country's own profile. Imports read both forms.

The API takes its region from one constant, `apps/api/src/health-records/fhir-region.ts`.

## Before an importer saves a record

Each `fromFhir` result is the record plus `subjectReference` and `losses`. Take those two off before saving: `const { losses, subjectReference, ...input } = fromFhirCondition(resource)`.

1. **Compare `subjectReference`** with the patient being imported, for example `"Patient/123"`. This package cannot know who that is. Refuse the record if it differs, and hold it for a person if it is null. Servers may send a full URL, so resolve it first.
2. **Hold a record with any `needs_review` loss** until a person has seen the original. Something that changes its meaning was not kept: a `modifierExtension` (we recognise none, so always hold these), `implicitRules`, a status code we could not keep, or words beside it that say something else, say no ("not", "no longer", "ruled out") or hold a question mark, a name denied or doubted in one place and not in another (see below), a severity whose words or second code name another one, an extra dose or dosage, a dose or route in the prescription that the statement lacks or gives differently, dose limits, rates and instructions, "as needed" or the timing of a dose, a "less than" on a dose, a prescription that says "do not take" or is only a plan, a sex at birth that we do not know, that contradicts itself or that has a second code we do not know, a gender that is "asked but declined" and something else too, text that says more than the fields, or a contained resource about another patient.
3. **Do not save a record with an `entered_in_error` loss** as a normal one. The source has withdrawn it.

### Names that disagree

A record keeps one name. `src/doubt.ts` compares it with the other texts and displays of the same condition, allergy, reaction, vaccine, medicine or reason. If the words differ and either side holds a denial or a doubt ("no", "without", "ruled out", "negative", "suspected", "history of", "exposure to", "NKDA", a question mark and more), it asks for a review. The rule is blunt on purpose: asking too often is acceptable, missing a denial is not.

Only these stay quiet:

- the same words on both sides, apart from case, punctuation, plurals and a SNOMED CT ending such as "(disorder)";
- "not otherwise specified", "NOS", "not elsewhere classified", "NEC" and "unspecified";
- "non-" as part of a word, if the other name does not have that word, or has it with "non" too: "Non-Hodgkin lymphoma" beside "NHL";
- "without ..." or "with no ..." after a term that has every word of the other name: "Migraine without aura" beside "Migraine". Not "with no evidence of ..." or "with no reaction ...";
- the ICD-10 endings "without complication(s)", "uncomplicated", "without esophagitis", "without (acute) exacerbation", "without status asthmaticus" and "site not specified", whatever the other name is ("T2DM"), unless that name has what the ending denies ("Complicated UTI") or any "with ..." of its own ("T2DM with ketoacidosis");
- "no." before a digit.

A word and its opposite always ask: "non-Hodgkin" beside "Hodgkin", "nonallergic" beside "allergy", "atypical" beside "typical", "inactive" beside "active". So do "hypo-" and "hyper-". Only the prefixes in `namesOpposite` are known. "Non" as a word of its own asks, unless the other name has the same word with "non".

So some published names ask although they agree, for example "Td (adult), not adsorbed", "Encounter for observation for suspected condition ruled out", "Epilepsy, not intractable" or "HER2-negative carcinoma" beside a shorter name, and so do two wordings of one denial. We accept that. A visit whose type is not in our list keeps no name, so any such word in it asks.

This reads English only. Names and texts longer than 1,000 characters are not analysed; they ask. A name with no other words beside it, only a code, is kept as it is and not reviewed.

### Severity, dose and route

The rule for these: quiet needs a positive match. The code lists what is allowed, never what is forbidden, and the whole text must be made of it. Any other word, number or sign asks. The one exception is a severity word in a name, because a name can hold any word.

- **Severity.** Every word of a condition's severity must name the one we keep, apart from "severity" and a SNOMED CT ending: "mild, grade 4" asks. A severity word in the name, or in any text or display, asks if it differs from the one we keep, also when none is coded: "Severe asthma" coded as mild or not at all. For an allergy this covers its name and every reaction: "severe hives" beside `mild`, or "anaphylaxis" beside `severe`. This includes what a person typed, so our own export of such a record asks too.
- **Dose** (`src/dose.ts`). Beside a coded dose, the text may hold each of these once, in any order:
  - the coded amount in the same unit, converted if needed: "500 mg" beside 0.5 g, "one tab" beside 1 tablet, "10 mg tablet" beside 10 mg;
  - a frequency ("twice daily", "BID", "every 4-6 hours"), a time ("at 8 am", "at bedtime", "with breakfast") and a duration ("for 7 days");
  - the coded route, or "by mouth" if none is coded;
  - "take", "give", "use" or "inject", "with food", "with water" and "as needed".

  A time may stand beside a once-a-day frequency only ("daily in the morning"): "twice daily at bedtime" asks. "Nightly", "every morning" and "once at bedtime" are both a time and a frequency, so "daily, nightly" asks.

  An amount given twice asks too, and so do two times ("in the morning and at bedtime"), a rate or total ("per hour", "a day"), "as directed", a number that can be read in two ways or is grouped wrongly ("5.000 mg", "10,0000 units") and a number of tablets beside milligrams. What a person typed follows the same rule, so our own export of an unusual text, frequency or route asks too. The list is `PHRASES`. Before adding to it, ask whether the phrase can change how much is taken. A text without a coded dose is kept as it is.

- **Unit.** A unit and a code that differ ask, and so does a unit in the text that is not the coded one. Letter case counts: "MU" is a million units and "mU" a thousandth. Only the spellings in `MEASURES` ("mg" and "MG", "mL" and "ML"), full names and counted things ("Tablet") are the same in another case; "Mg", "G" and every unit we do not know ask. With a digit, a power or a second unit in either ("10\*3 IU", "mg/mL"), they must be identical.
- **Route** (`src/route.ts`). Every word beside a code must name that same route, or be "route", "via", "by", "use", "into" or "the". "PO/NG" beside oral asks. "Injection" is allowed beside a route that is one, but does not name it. Two codes, or a prescription inside with another route, ask.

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
| Allergy severity "unknown", which is "not sure"       | A note with the id `severity-unknown`                    |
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
