-- The people and places that care for a person.

CREATE TABLE "CareTeamMember" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "practice" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "portalUrl" TEXT,
    "notes" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL,
    "draftId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CareTeamMember_pkey" PRIMARY KEY ("id"),
    -- It becomes a link on the page. Anything else could run something there.
    CONSTRAINT "CareTeamMember_portalUrl_check" CHECK ("portalUrl" ~ '^https?://')
);
CREATE UNIQUE INDEX "CareTeamMember_userId_draftId_key" ON "CareTeamMember"("userId", "draftId");
CREATE INDEX "CareTeamMember_profileId_idx" ON "CareTeamMember"("profileId");
-- Whom they go to first: at most one.
CREATE UNIQUE INDEX "CareTeamMember_one_primary_key" ON "CareTeamMember"("userId") WHERE "isPrimary";
ALTER TABLE "CareTeamMember" ADD CONSTRAINT "CareTeamMember_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CareTeamMember" ADD CONSTRAINT "CareTeamMember_profileId_fkey"
  FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The person alone. Nothing for family members, the worker or the system role.
ALTER TABLE "CareTeamMember" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "CareTeamMember" TO familia_app;
CREATE POLICY care_team_member_self ON "CareTeamMember" TO familia_app
  USING ("userId" = app.current_user_id());
