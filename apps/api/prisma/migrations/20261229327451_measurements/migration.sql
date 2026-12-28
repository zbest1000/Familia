-- Weight, blood pressure and resting heart rate over time.

CREATE TABLE "Measurement" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "secondValue" DOUBLE PRECISION,
    "unit" TEXT NOT NULL,
    "measuredOn" DATE NOT NULL,
    "notes" TEXT,
    "source" TEXT NOT NULL,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Measurement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Measurement_unit_check" CHECK (
      "kind" = 'weight' AND "unit" IN ('kg', 'lb')
      OR "kind" = 'blood_pressure' AND "unit" = 'mmHg'
      OR "kind" = 'heart_rate' AND "unit" = '/min'
    ),
    -- Only a blood pressure has two numbers, the higher one first.
    CONSTRAINT "Measurement_value_check" CHECK (
      "value" > 0 AND CASE WHEN "kind" = 'blood_pressure'
        THEN "secondValue" IS NOT NULL AND "secondValue" > 0 AND "secondValue" < "value"
        ELSE "secondValue" IS NULL END
    )
);
CREATE UNIQUE INDEX "Measurement_userId_draftId_key" ON "Measurement"("userId", "draftId");
CREATE INDEX "Measurement_userId_measuredOn_idx" ON "Measurement"("userId", "measuredOn");
CREATE INDEX "Measurement_profileId_idx" ON "Measurement"("profileId");
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Measurement" ADD CONSTRAINT "Measurement_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The person alone. Nothing for family members, the worker or the system role.
ALTER TABLE "Measurement" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Measurement" TO familia_app;
CREATE POLICY measurement_self ON "Measurement" TO familia_app
  USING ("userId" = app.current_user_id());
