# @familia/fhir

Converts health records to and from HL7 FHIR R4 (4.0.1), using US Core profiles where one exists. Pure functions: no database, network or clock.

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

## Rules

- **Nothing is made up.** A date known only as "2019" stays "2019". An unknown value is left out, or marked unknown the way FHIR defines.
- **Everything the user entered survives** export and import, apart from the exceptions below.
- **Imports show what they lost.** Every `fromFhir` result has a `losses` list with the path of each element that was dropped, changed or missing. It holds paths only, never health content. Remove it before saving the record: `const { losses, ...input } = fromFhirCondition(resource)`.
- **Check `losses` for `entered_in_error`** before saving. The source has withdrawn that record.
- A status that our types do not define throws in `toFhir`.
- No private extensions. The HL7 validator rejects those it does not know.

## Where a value goes when FHIR has no field for it

| Value                                                 | In FHIR                                                  |
| ----------------------------------------------------- | -------------------------------------------------------- |
| Condition resolved date, when the status is not ended | A note with the id `resolved-date`                       |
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
- Patient does not carry blood type, units, time zone or privacy settings.
