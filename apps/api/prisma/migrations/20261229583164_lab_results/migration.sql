-- Results of laboratory tests, as the lab's report says them.

CREATE TABLE "LabResult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "codeSystem" TEXT,
    "code" TEXT,
    "status" TEXT NOT NULL,
    "value" TEXT,
    "unit" TEXT,
    "unitCode" TEXT,
    "referenceRange" TEXT,
    "flag" TEXT,
    "takenOn" TIMESTAMP(3),
    "takenOnPrecision" TEXT NOT NULL DEFAULT 'day',
    "performedBy" TEXT,
    "panel" TEXT,
    "panelCodeSystem" TEXT,
    "panelCode" TEXT,
    "notes" TEXT,
    "source" TEXT NOT NULL,
    "sensitivity" TEXT NOT NULL DEFAULT 'standard',
    "sensitivityChosen" BOOLEAN NOT NULL DEFAULT false,
    "sourceSystem" TEXT,
    "sourceRecordId" TEXT,
    "sourceUpdatedAt" TIMESTAMP(3),
    "fhirOriginal" JSONB,
    "originalValues" JSONB,
    "changedByUserAt" TIMESTAMP(3),
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabResult_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "LabResult_status_check" CHECK ("status" IN ('registered', 'preliminary', 'final',
      'amended', 'corrected', 'cancelled', 'entered_in_error', 'unknown')),
    CONSTRAINT "LabResult_takenOnPrecision_check"
      CHECK ("takenOnPrecision" IN ('year', 'month', 'day'))
);
CREATE UNIQUE INDEX "LabResult_userId_sourceSystem_sourceRecordId_key"
  ON "LabResult"("userId", "sourceSystem", "sourceRecordId");
CREATE UNIQUE INDEX "LabResult_userId_draftId_key" ON "LabResult"("userId", "draftId");
CREATE INDEX "LabResult_userId_idx" ON "LabResult"("userId");
CREATE INDEX "LabResult_profileId_idx" ON "LabResult"("profileId");
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LabResult" ADD CONSTRAINT "LabResult_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The person alone. Nothing for family members, the worker or the system role.
ALTER TABLE "LabResult" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "LabResult" TO familia_app;
CREATE POLICY lab_result_self ON "LabResult" TO familia_app
  USING ("userId" = app.current_user_id());
