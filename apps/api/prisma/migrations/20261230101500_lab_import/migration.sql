-- Laboratory results can come from another health system now. As for the other kinds: whether the
-- person must look closely. Null if we don't know, which counts as yes.
ALTER TABLE "LabResult" ADD COLUMN "hasImportDoubts" BOOLEAN;
