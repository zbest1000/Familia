// Health records and the daily journal are kept apart: records may come from
// or go to clinicians, while the journal is the user's own day-to-day logging.

export type RecordLayer = "health_record" | "daily_journal";

export type ClinicalModel =
  | "Condition"
  | "Medication"
  | "Allergy"
  | "Immunization"
  | "Encounter"
  | "LabResult"
  | "VaultDocument"
  | "StagedExtraction";

export type JournalModel = "CheckIn" | "WearableSample" | "DoseMark";

export const RECORD_LAYER: Record<ClinicalModel | JournalModel, RecordLayer> = {
  Condition: "health_record",
  Medication: "health_record",
  Allergy: "health_record",
  Immunization: "health_record",
  Encounter: "health_record",
  LabResult: "health_record",
  VaultDocument: "health_record",
  StagedExtraction: "health_record",
  CheckIn: "daily_journal",
  WearableSample: "daily_journal",
  DoseMark: "daily_journal",
};
