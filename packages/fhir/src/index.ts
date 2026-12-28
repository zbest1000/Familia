export * from "./allergy.js";
export * from "./bundle.js";
export * from "./check-in.js";
export * from "./condition.js";
export * from "./encounter.js";
export * from "./family-history.js";
export * from "./health-answers.js";
export * from "./immunization.js";
export * from "./medication.js";
export * from "./patient.js";
export * from "./prescription.js";
export { isNoKnownAllergy } from "./no-known.js";
export { statesOtherDose } from "./dose.js";
export type { AnswerInput, ImportedAnswer } from "./answers.js";
export type { PatientRef, Region } from "./elements.js";
export type { Imported, MappingLoss } from "./losses.js";
/** The types of FHIR R4 resources, for an importer. */
export type * as Fhir from "fhir/r4";
