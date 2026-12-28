-- The period calendar. A person turns it on themselves, and only they see any of it.
SET LOCAL lock_timeout = '5s';

CREATE TABLE "CycleSettings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "on" BOOLEAN NOT NULL DEFAULT false,
    "showOnHome" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CycleSettings_pkey" PRIMARY KEY ("id"),
    -- While it is off, Home shows nothing of it.
    CONSTRAINT "CycleSettings_showOnHome_check" CHECK ("on" OR NOT "showOnHome")
);
CREATE UNIQUE INDEX "CycleSettings_userId_key" ON "CycleSettings"("userId");
ALTER TABLE "CycleSettings" ADD CONSTRAINT "CycleSettings_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CycleDay" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "bleeding" TEXT,
    "body" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "mood" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "pain" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CycleDay_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CycleDay_bleeding_check"
      CHECK ("bleeding" IN ('none', 'spotting', 'light', 'medium', 'heavy')),
    CONSTRAINT "CycleDay_body_check" CHECK ("body" <@
      ARRAY['cramps', 'headache', 'tender_breasts', 'bloated', 'tired', 'back_pain']),
    CONSTRAINT "CycleDay_mood_check" CHECK ("mood" <@
      ARRAY['calm', 'happy', 'sensitive', 'sad', 'irritable']),
    CONSTRAINT "CycleDay_pain_check" CHECK ("pain" BETWEEN 0 AND 10)
);
CREATE UNIQUE INDEX "CycleDay_userId_date_key" ON "CycleDay"("userId", "date");
ALTER TABLE "CycleDay" ADD CONSTRAINT "CycleDay_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role. A row can't move
-- to another person or another day.

ALTER TABLE "CycleSettings" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ("on", "showOnHome", "updatedAt") ON "CycleSettings" TO familia_app;
CREATE POLICY cycle_settings_self ON "CycleSettings" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "CycleDay" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE ("bleeding", "body", "mood", "pain", "updatedAt")
  ON "CycleDay" TO familia_app;
CREATE POLICY cycle_day_self ON "CycleDay" TO familia_app
  USING ("userId" = app.current_user_id());
