-- Checkups: what a person said about each, when it was done, and whether they want to see
-- those about sexual health. Only the person sees any of it.

CREATE TABLE "Checkup" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rule" TEXT,
    "name" TEXT,
    "intervalMonths" INTEGER,
    "nextOn" DATE,
    "nextSetOn" DATE,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Checkup_pkey" PRIMARY KEY ("id"),
    -- One that we have a rule for, or one that the person named.
    CONSTRAINT "Checkup_rule_or_name_check" CHECK (("rule" IS NULL) <> ("name" IS NULL)),
    CONSTRAINT "Checkup_intervalMonths_check" CHECK ("intervalMonths" BETWEEN 1 AND 240),
    CONSTRAINT "Checkup_nextOn_check" CHECK (("nextOn" IS NULL) = ("nextSetOn" IS NULL))
);
CREATE UNIQUE INDEX "Checkup_userId_rule_key" ON "Checkup"("userId", "rule");
CREATE UNIQUE INDEX "Checkup_userId_draftId_key" ON "Checkup"("userId", "draftId");
CREATE UNIQUE INDEX "Checkup_id_userId_key" ON "Checkup"("id", "userId");
ALTER TABLE "Checkup" ADD CONSTRAINT "Checkup_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CheckupDone" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "checkupId" TEXT NOT NULL,
    "doneOn" TEXT NOT NULL,
    "test" TEXT,
    "draftId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckupDone_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CheckupDone_doneOn_check" CHECK ("doneOn" ~ '^\d{4}(-\d\d(-\d\d)?)?$')
);
CREATE UNIQUE INDEX "CheckupDone_userId_draftId_key" ON "CheckupDone"("userId", "draftId");
CREATE INDEX "CheckupDone_checkupId_idx" ON "CheckupDone"("checkupId");
ALTER TABLE "CheckupDone" ADD CONSTRAINT "CheckupDone_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- With the owner, because a foreign key doesn't look at row-level security: nobody can put a
-- date on another person's checkup.
ALTER TABLE "CheckupDone" ADD CONSTRAINT "CheckupDone_checkupId_userId_fkey"
  FOREIGN KEY ("checkupId", "userId") REFERENCES "Checkup"("id", "userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CheckupChoices" (
    "userId" TEXT NOT NULL,
    "sexualHealth" BOOLEAN NOT NULL DEFAULT false,
    "isSexuallyActive" BOOLEAN,
    "hasHigherChance" BOOLEAN,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckupChoices_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "CheckupChoices" ADD CONSTRAINT "CheckupChoices_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Checkup" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE,
  UPDATE ("intervalMonths", "nextOn", "nextSetOn", "isHidden", "updatedAt")
  ON "Checkup" TO familia_app;
CREATE POLICY checkup_self ON "Checkup" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "CheckupDone" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON "CheckupDone" TO familia_app;
CREATE POLICY checkup_done_self ON "CheckupDone" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "CheckupChoices" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT,
  UPDATE ("sexualHealth", "isSexuallyActive", "hasHigherChance", "updatedAt")
  ON "CheckupChoices" TO familia_app;
CREATE POLICY checkup_choices_self ON "CheckupChoices" TO familia_app
  USING ("userId" = app.current_user_id());
