-- Reminders, and how far they have been emailed.

CREATE TABLE "Reminder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "schedule" JSONB,
    "isOn" BOOLEAN NOT NULL,
    -- Off until the person turns it on.
    "byEmail" BOOLEAN NOT NULL DEFAULT false,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Reminder_pkey" PRIMARY KEY ("id"),
    -- One of the person's own has a schedule. An automatic one goes by what is recorded.
    CONSTRAINT "Reminder_kind_check" CHECK (
      "kind" IN ('walk', 'stand', 'water', 'break', 'own')
        AND "schedule" IS NOT NULL AND jsonb_typeof("schedule") = 'object'
      OR "kind" IN ('dose', 'checkup', 'visit') AND "schedule" IS NULL
    ),
    CONSTRAINT "Reminder_text_check" CHECK (("kind" = 'own') = ("text" IS NOT NULL))
);
CREATE UNIQUE INDEX "Reminder_userId_draftId_key" ON "Reminder"("userId", "draftId");
-- At most one of each automatic kind.
CREATE UNIQUE INDEX "Reminder_one_automatic_key" ON "Reminder"("userId", "kind")
  WHERE "schedule" IS NULL;
ALTER TABLE "Reminder" ADD CONSTRAINT "Reminder_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ReminderSettings" (
    "userId" TEXT NOT NULL,
    "timeZone" TEXT NOT NULL,
    "lookedUntil" TIMESTAMP(3) NOT NULL,
    "lookAt" TIMESTAMP(3),
    -- On which day each checkup that is due is reminded of, so that each comes once.
    "checkupDays" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "ReminderSettings_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ReminderSettings_checkupDays_check"
      CHECK (jsonb_typeof("checkupDays") = 'object')
);
CREATE INDEX "ReminderSettings_lookAt_idx" ON "ReminderSettings"("lookAt");
ALTER TABLE "ReminderSettings" ADD CONSTRAINT "ReminderSettings_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role.

ALTER TABLE "Reminder" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Reminder" TO familia_app;
CREATE POLICY reminder_self ON "Reminder" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "ReminderSettings" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "ReminderSettings" TO familia_app;
CREATE POLICY reminder_settings_self ON "ReminderSettings" TO familia_app
  USING ("userId" = app.current_user_id());

-- ─── For the sweep ────────────────────────────────────────────────────
-- Whose reminders to look at now, and nothing else about them. An account that isn't ready gets
-- no email. The job asks again before it sends one.

CREATE FUNCTION app.reminders_to_look_at(
  after_id text, max_rows integer, terms_versions text[], health_versions text[]
)
RETURNS TABLE ("userId" text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT s."userId" FROM public."ReminderSettings" s
  WHERE s."lookAt" <= timezone('UTC', now()) AND s."userId" > after_id
    AND app.account_state(s."userId", terms_versions, health_versions) = 'ready'
  ORDER BY s."userId"
  LIMIT max_rows;
$$;
REVOKE EXECUTE ON FUNCTION app.reminders_to_look_at(text, integer, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.reminders_to_look_at(text, integer, text[], text[])
  TO familia_system;
