-- Insurance plans, as people copy them from their cards.

CREATE TABLE "InsurancePlan" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "insurer" TEXT NOT NULL,
    "planName" TEXT,
    "relationToHolder" TEXT,
    "holderName" TEXT,
    "memberIdEnc" TEXT,
    "groupNumber" TEXT,
    "rxBin" TEXT,
    "rxPcn" TEXT,
    "memberPhone" TEXT,
    "providerPhone" TEXT,
    "pharmacyPhone" TEXT,
    "startsOn" DATE,
    "endsOn" DATE,
    "deductible" TEXT,
    "outOfPocketMax" TEXT,
    "copays" TEXT,
    "frontPhotoId" TEXT,
    "backPhotoId" TEXT,
    "source" TEXT NOT NULL,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsurancePlan_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InsurancePlan_type_check"
      CHECK ("type" IN ('medical', 'dental', 'vision', 'pharmacy', 'other')),
    CONSTRAINT "InsurancePlan_relation_check"
      CHECK ("relationToHolder" IN ('self', 'spouse', 'child', 'other')),
    CONSTRAINT "InsurancePlan_dates_check" CHECK ("endsOn" >= "startsOn"),
    -- Only what encryptField() returns. A member ID in plain text is a mistake in our code.
    CONSTRAINT "InsurancePlan_memberIdEnc_check"
      CHECK ("memberIdEnc" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
);
CREATE UNIQUE INDEX "InsurancePlan_userId_draftId_key" ON "InsurancePlan"("userId", "draftId");
CREATE INDEX "InsurancePlan_profileId_idx" ON "InsurancePlan"("profileId");
CREATE INDEX "InsurancePlan_frontPhotoId_idx" ON "InsurancePlan"("frontPhotoId");
CREATE INDEX "InsurancePlan_backPhotoId_idx" ON "InsurancePlan"("backPhotoId");
-- One plan of each type is the main one. Prisma can't describe this index.
CREATE UNIQUE INDEX "InsurancePlan_one_primary" ON "InsurancePlan"("userId", "type")
  WHERE "isPrimary";
ALTER TABLE "InsurancePlan" ADD CONSTRAINT "InsurancePlan_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InsurancePlan" ADD CONSTRAINT "InsurancePlan_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InsurancePlan" ADD CONSTRAINT "InsurancePlan_frontPhotoId_fkey"
  FOREIGN KEY ("frontPhotoId") REFERENCES "VaultDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InsurancePlan" ADD CONSTRAINT "InsurancePlan_backPhotoId_fkey"
  FOREIGN KEY ("backPhotoId") REFERENCES "VaultDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The person alone. Nothing for family members, the worker or the system role.
ALTER TABLE "InsurancePlan" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "InsurancePlan" TO familia_app;
CREATE POLICY insurance_plan_self ON "InsurancePlan" TO familia_app
  USING ("userId" = app.current_user_id());
