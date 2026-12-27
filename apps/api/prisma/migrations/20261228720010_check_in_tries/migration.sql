-- Which try to save a check-in its answers are from, counted by the form. A request that was
-- on its way for long can arrive after a later correction, and must not undo it.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CheckIn" ADD COLUMN "draftTry" INTEGER;
