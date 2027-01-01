-- When the person changed a measurement that came from somebody else, as in the other records. What
-- a clinician wrote and the person changed must not look as if the clinician had written it.
ALTER TABLE "Measurement" ADD COLUMN "changedByUserAt" TIMESTAMP(3);
