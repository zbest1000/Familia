-- How often someone does their check-in. Every form saved 'daily' without asking,
-- and a FHIR export says it as their answer. NULL means that they did not say.
ALTER TABLE "CheckIn" ALTER COLUMN "cadence" DROP NOT NULL;
UPDATE "CheckIn" SET "cadence" = NULL WHERE "cadence" = 'daily';
