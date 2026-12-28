-- The ID that a form gives a record before it is saved, so that sending it again does not
-- save another one. Unique for each person only, for the reason given at the draft of a
-- check-in: the same ID from someone else must neither be refused nor tell that it is in use.
ALTER TABLE "Condition" ADD COLUMN "draftId" UUID;
ALTER TABLE "Medication" ADD COLUMN "draftId" UUID;
ALTER TABLE "Allergy" ADD COLUMN "draftId" UUID;
ALTER TABLE "Immunization" ADD COLUMN "draftId" UUID;
ALTER TABLE "Encounter" ADD COLUMN "draftId" UUID;
CREATE UNIQUE INDEX "Condition_userId_draftId_key" ON "Condition"("userId", "draftId");
CREATE UNIQUE INDEX "Medication_userId_draftId_key" ON "Medication"("userId", "draftId");
CREATE UNIQUE INDEX "Allergy_userId_draftId_key" ON "Allergy"("userId", "draftId");
CREATE UNIQUE INDEX "Immunization_userId_draftId_key" ON "Immunization"("userId", "draftId");
CREATE UNIQUE INDEX "Encounter_userId_draftId_key" ON "Encounter"("userId", "draftId");
