-- The ID that a form gives a check-in before it is saved, so that sending it again does not
-- save another one. It is unique for each person only: the same ID from someone else must
-- neither be refused nor tell them that it is in use.
ALTER TABLE "CheckIn" ADD COLUMN "draftId" UUID;
CREATE UNIQUE INDEX "CheckIn_userId_draftId_key" ON "CheckIn"("userId", "draftId");
