# @familia/fhir

Converts health records to and from HL7 FHIR R4 (4.0.1), for the US (US Core 6.1.0) or any other country (plain R4). Pure functions: no database, network or clock.

| Record              | FHIR resource         | Functions                                      |
| ------------------- | --------------------- | ---------------------------------------------- |
| Profile             | Patient               | `toFhirPatient`, `fromFhirPatient`             |
| Condition           | Condition             | `toFhirCondition`, `fromFhirCondition`         |
| Medication          | MedicationStatement   | `toFhirMedication`, `fromFhirMedication`       |
| Allergy             | AllergyIntolerance    | `toFhirAllergy`, `fromFhirAllergy`             |
| Vaccine             | Immunization          | `toFhirImmunization`, `fromFhirImmunization`   |
| Visit               | Encounter             | `toFhirEncounter`, `fromFhirEncounter`         |
| Lab result          | Observation           | `toFhirLabResult`, `fromFhirLabResult`         |
| A lab's report      | DiagnosticReport      | `toFhirLabReports`, `fromFhirLabReport`        |
| Check-in            | QuestionnaireResponse | `toFhirCheckIn`, `fromFhirCheckIn`             |
| Health answers      | See "Health answers"  | `toFhirHealthAnswers`, `fromFhirHealthAnswer`  |
| A relative's cancer | FamilyMemberHistory   | `toFhirFamilyHistory`, `fromFhirFamilyHistory` |
| All of them         | Bundle (`collection`) | `toBundle`                                     |

## Lab results

- Each result is an Observation of the category `laboratory`. LOINC codes are kept when the source gives them; we never look one up. A number is a `valueQuantity`, with its UCUM code if the unit is one that we know. Anything else is a `valueString`. A number that was written in another way ("6.70") keeps that in the extension for original text.
- The range and the flag are the lab's own words. We never make either from a value.
- Results that have the same panel, day and lab are together in one DiagnosticReport. Its ID is made from those, so it is the same in every export. A result without a panel is in no report.
- To import: read an Observation with `fromFhirLabResult` only if `isLabObservation` is true. Read its report with `fromFhirLabReport`, and give each result the panel, and the day and lab that it lacks, with `withReport`. Values that our record has no place for, such as components or a range for some people only, are losses that ask for a review.

## Region

Every export needs a `region`: `toFhirCondition(record, { patientId, region })` and `toBundle({ patientId, region, ... })`. There is no default.

|                 | `"us"`                                 | `"international"`                                        |
| --------------- | -------------------------------------- | -------------------------------------------------------- |
| Profiles        | US Core, where one exists for the type | None                                                     |
| Sex at birth    | `us-core-birthsex`                     | HL7 `individual-recordedSexOrGender`, type LOINC 76689-9 |
| Gender identity | `us-core-genderIdentity`               | HL7 `individual-genderIdentity`                          |

Someone who would rather not say gets the code `asked-declined` for either answer. In the US form, sex at birth has no such code: it is `UNK` with our own words. No answer is left out.

"International" does not claim any country's own profile. Imports read both forms.

In the API, the region depends on the country: `fhirRegion(country)` in `apps/api/src/health-records/fhir-region.ts`. Only tests use it so far, because no route exports FHIR yet.

## Measurements

`toFhirMeasurement` and `fromFhirMeasurement` (`src/measurement.ts`) turn one weight, blood pressure or resting heart rate into an Observation with the category `vital-signs`, and back. `toBundle` takes them as `measurements`. The weight in the health questions is another resource.

| Kind               | Code                                                                        | Unit              | US Core profile          |
| ------------------ | --------------------------------------------------------------------------- | ----------------- | ------------------------ |
| Weight             | LOINC 29463-7                                                               | `kg` or `[lb_av]` | `us-core-body-weight`    |
| Blood pressure     | LOINC 85354-9, with the components 8480-6 (systolic) and 8462-4 (diastolic) | `mm[Hg]`          | `us-core-blood-pressure` |
| Resting heart rate | LOINC 8867-4, which US Core asks for, and 40443-4, which says "resting"     | `/min`            | `us-core-heart-rate`     |

- The date is a day. A time of day is dropped on import, and listed as changed. A month or year is not enough: the day is missing then.
- "Less than", another unit or a number that nobody could type gives no reading, and asks.
- A heart rate that doesn't say "at rest" is read, and asks. So do an interpretation ("high"), a reference range, a body site and a privacy label: we keep none of them.
- The person is the performer only if they typed it.
- `fromFhirHealthAnswer` reads a weight too. Nothing in FHIR says which of the two it was, so an importer has to choose one, and not save it twice.

## Health answers

Each answer is a resource of its own, because each has its own date and privacy label. Its ID is made from the profile's ID and the question, so it is the same in every export.

| Answer                                                                      | When answered                                                                                                                                                                                                                  | "I don't know", "I'd rather not say"                                    |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Height                                                                      | Observation, LOINC 8302-2, `us-core-body-height`, UCUM `cm` or `[in_i]`                                                                                                                                                        | QuestionnaireResponse                                                   |
| Weight                                                                      | Observation, LOINC 29463-7, `us-core-body-weight`, UCUM `kg` or `[lb_av]`                                                                                                                                                      | QuestionnaireResponse                                                   |
| Smoking                                                                     | Observation, LOINC 72166-2, `us-core-smokingstatus`, SNOMED CT 266919005 never, 8517006 former, 77176002 current. Components: years (LOINC 67741-9, UCUM `a`), date of stopping (LOINC 74010-0), cigarettes a day (words only) | QuestionnaireResponse; for a detail, the component's `dataAbsentReason` |
| No known allergies                                                          | AllergyIntolerance, SNOMED CT 716186003, active, confirmed, the patient as asserter                                                                                                                                            | QuestionnaireResponse                                                   |
| Organs, no medications, no conditions, cancer, risk gene, no family history | QuestionnaireResponse                                                                                                                                                                                                          | QuestionnaireResponse                                                   |
| A relative's cancer                                                         | FamilyMemberHistory, `partial`: relative in v3-RoleCode; SNOMED CT 254837009 breast, 363443007 ovary, 781382000 colon or rectum; age in years                                                                                  | For the age: a `data-absent-reason` extension                           |

- **Three things stay apart.** "I don't know" is `asked-unknown`, "I'd rather not say" is `asked-declined`, and a question without an answer is not in the export. The first two are worded as a question ("Known allergies?"), so that a reader who ignores the reason sees no denial.
- **Height and weight go out as typed,** in that unit. Nothing is converted.
- **Cancer, gene and family history are labelled restricted** in every state, also "I'd rather not say". An answer about cancer never becomes a Condition.
- **A record wins over "I have none".** `toBundle` leaves the statement out, in every state, beside a current record of that kind, by the same rule as everywhere (`isCurrent`): a paused medicine and a condition in remission count. "No conditions" is also left out beside "I have or had cancer". Family history differs: "I don't know" stays beside a relative's cancer, because it is about the others, and its text says so. That includes a record read from a document that nobody has confirmed. Such a record is itself never exported.
- **"partial"** and a note say that we asked about three cancers only. "completed" could be read as "this relative had nothing else". The note also says that each entry is one cancer, and that several can be about the same relative: we don't ask that.
- **A gene answer of "false" means that a test found none.** Without a test, the answer is "I don't know". The text says so.
- **Pass `healthProfile` to `toBundle` in every export.** It is optional, and without it the bundle has no "no known allergies" and no answer at all, and nothing says that they are missing.
- **Family history names no relative** and links to none of the person's family members in the app.
- R4 also allows an empty List with `nilknown` for "no medications" and "no conditions". We use the response, so that all three states have one form.

To import: read an AllergyIntolerance for which `isNoKnownAllergy` is true with `fromFhirHealthAnswer`, never as an allergy. `fromFhirAllergy` never takes a denial ("NKDA", "Allergies: none") for a name, and asks for a review. If a real name stands beside it ("NKDA, but peanuts"), it keeps the name and asks too. It reads English only. `fromFhirHealthAnswer` returns `answers` (at most one, checked against the limits of the app) and `at`, both without a guess: an Observation or a form that we do not know gives no answer and a loss. Save the answers with the API's own rules, because an allergy may be there already. An answer has no field for what else a resource says. So anything besides it asks for a review, unless `src/strict.ts` or the mapper lists it as harmless: other words for the same thing, dates, who wrote it down. That includes a second code, another text, a unit that differs from its code, two answers, a note, a reaction, a `focus`, and "Step-mother" beside the code for a mother. An element that nobody thought of asks too. A list or text of the wrong type, or more than 60 levels deep, is left out by `src/tidy.ts` and asks. Words beside a known code or status pass only if all of them are on a list of names for exactly that one (`isOneOf` in `src/elements.ts`), and a system's own code passes too if it has no words. **List what may pass, never what may not.** Only free text has no such list: names of allergies, illnesses and people.

The date of an answer can be only a day, and stays as written. A month or year counts as no date, because a height or weight in US Core needs at least a day. Heights and weights keep their decimals. `tests/examples` holds the published examples that these readers are tested with.

One FamilyMemberHistory can hold several cancers, so `fromFhirFamilyHistory` returns `entries`.

## Before an importer saves a record

`apps/api/src/connect` imports from other health systems by these rules, and `fromFhirPrescription` reads a `MedicationRequest` for it as if it were a statement. Whoever builds another importer has to **tell the person which records are held**, and why, as long as they are: allergies first, because someone who sees a list without one relies on it. Until a held record is decided, the answer that there is none of its kind may not be saved or exported either: "no known allergies" for an allergy, "I take none" for a medicine, "no conditions" for a condition.

Each `fromFhir` result is the record plus `subjectReference` and `losses`. Take those two off before saving: `const { losses, subjectReference, ...input } = fromFhirCondition(resource)`.

1. **Compare `subjectReference`** with the patient being imported, for example `"Patient/123"`. This package cannot know who that is. Refuse the record if it differs, and hold it for a person if it is null. Servers may send a full URL, so resolve it first.
2. **Hold a record with any `needs_review` loss** until a person has seen the original. Something that changes its meaning was not kept: a `modifierExtension` (we recognise none, so always hold these), `implicitRules`, a status code we could not keep, any words beside it other than its own ("Active" beside `active`; "Aktiv" asks too), a name denied or doubted in one place and not in another (see below), a severity whose words or second code name another one, an extra dose or dosage, a dose or route in the prescription that the statement lacks or gives differently, dose limits, rates and instructions, "as needed" or the timing of a dose, a "less than" on a dose, a prescription that says "do not take" or is only a plan, a sex at birth that we do not know, that contradicts itself or that has a second code we do not know, a gender that is "asked but declined" and something else too, text that says more than the fields, or a contained resource about another patient.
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
