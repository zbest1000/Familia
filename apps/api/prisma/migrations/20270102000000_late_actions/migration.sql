-- What was pressed on a watch or said to Siri can arrive late, twice, or after its undo. So the
-- IDs of these actions are kept, and which dose marks each one made.

-- No dose, no time and no medicine, so that a mark that was deleted leaves nothing behind but this.
CREATE TABLE "LateAction" (
    "userId" TEXT NOT NULL,
    -- From the device. Unique for each person only: the same ID from someone else must neither be
    -- refused nor tell that it is in use.
    "id" UUID NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "undoneAt" TIMESTAMP(3),

    CONSTRAINT "LateAction_pkey" PRIMARY KEY ("userId", "id")
);
ALTER TABLE "LateAction" ADD CONSTRAINT "LateAction_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The action that made the mark, until somebody changes the mark. Only for a dose with a time:
-- one that was taken as needed can't come late.
ALTER TABLE "DoseMark" ADD COLUMN "actionId" UUID;
ALTER TABLE "DoseMark" ADD CONSTRAINT "DoseMark_actionId_check"
  CHECK ("actionId" IS NULL OR "dueAt" IS NOT NULL);
CREATE INDEX "DoseMark_userId_actionId_idx" ON "DoseMark"("userId", "actionId");

-- ─── Who may see and change them ──────────────────────────────────────
-- The person alone. Nothing for family members, the worker or the system role.

ALTER TABLE "LateAction" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE, UPDATE ("undoneAt") ON "LateAction" TO familia_app;
CREATE POLICY late_action_self ON "LateAction" TO familia_app
  USING ("userId" = app.current_user_id());

GRANT UPDATE ("actionId") ON "DoseMark" TO familia_app;
