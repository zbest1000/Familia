-- A pregnancy that a person tracks, and their daily check-ins about it.

CREATE TABLE "Pregnancy" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    -- What the person gave: the due date, or the first day of the last period.
    "basis" TEXT NOT NULL,
    "basisDate" DATE NOT NULL,
    "showOnHome" BOOLEAN NOT NULL DEFAULT false,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Pregnancy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Pregnancy_basis_check" CHECK ("basis" IN ('due_date', 'last_period')),
    CONSTRAINT "Pregnancy_endReason_check" CHECK (
      "endReason" IS NULL OR "endedAt" IS NOT NULL AND "endReason" IN ('birth', 'loss', 'stopped')
    ),
    -- Nothing on Home reminds of one that ended.
    CONSTRAINT "Pregnancy_showOnHome_check" CHECK ("endedAt" IS NULL OR NOT "showOnHome")
);
-- For the check-ins, which name both.
CREATE UNIQUE INDEX "Pregnancy_id_userId_key" ON "Pregnancy"("id", "userId");
CREATE INDEX "Pregnancy_userId_idx" ON "Pregnancy"("userId");
-- One at a time.
CREATE UNIQUE INDEX "Pregnancy_one_current" ON "Pregnancy"("userId") WHERE "endedAt" IS NULL;
ALTER TABLE "Pregnancy" ADD CONSTRAINT "Pregnancy_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PregnancyCheckIn" (
    "id" TEXT NOT NULL,
    "pregnancyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "feeling" TEXT,
    "pains" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "pain" INTEGER,
    "movement" TEXT,
    "note" TEXT,
    "tellDoctor" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PregnancyCheckIn_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PregnancyCheckIn_pain_check" CHECK ("pain" BETWEEN 0 AND 10)
);
-- One for each day.
CREATE UNIQUE INDEX "PregnancyCheckIn_pregnancyId_day_key"
  ON "PregnancyCheckIn"("pregnancyId", "day");
-- With the person, because a foreign key does not go by row-level security: nobody can add a
-- check-in to someone else's pregnancy.
ALTER TABLE "PregnancyCheckIn" ADD CONSTRAINT "PregnancyCheckIn_pregnancyId_userId_fkey"
  FOREIGN KEY ("pregnancyId", "userId") REFERENCES "Pregnancy"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role.

ALTER TABLE "Pregnancy" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Pregnancy" TO familia_app;
CREATE POLICY pregnancy_self ON "Pregnancy" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "PregnancyCheckIn" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "PregnancyCheckIn" TO familia_app;
CREATE POLICY pregnancy_check_in_self ON "PregnancyCheckIn" TO familia_app
  USING ("userId" = app.current_user_id());
