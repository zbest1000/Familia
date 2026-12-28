-- What the last import could not bring in: kinds and numbers, and nothing that a record says.
ALTER TABLE "HealthConnection" ADD COLUMN "missing" JSONB;

-- Of an imported record: whether the person must look closely. So that the list of records to
-- check needs no originals. Null if we don't know, which counts as yes.
ALTER TABLE "Condition" ADD COLUMN "hasImportDoubts" BOOLEAN;
ALTER TABLE "Medication" ADD COLUMN "hasImportDoubts" BOOLEAN;
ALTER TABLE "Allergy" ADD COLUMN "hasImportDoubts" BOOLEAN;
ALTER TABLE "Immunization" ADD COLUMN "hasImportDoubts" BOOLEAN;
ALTER TABLE "Encounter" ADD COLUMN "hasImportDoubts" BOOLEAN;
