-- The optional second sign-in step, checks of who is asking before a sensitive
-- action, and which devices a person has signed in on.

-- ─── The second step ──────────────────────────────────────────────────
-- The secret of a person's authenticator app, encrypted by the API. The second
-- step is on once "confirmedAt" is set.
CREATE TABLE "TotpCredential" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "secretEnc" TEXT NOT NULL,
  "confirmedAt" TIMESTAMP(3),
  "lastUsedStep" INTEGER,
  -- The recovery codes that work. Others wait until the person has saved them.
  "codeSetId" TEXT,
  -- For the link in the email that says it was turned on.
  "undoTokenHash" TEXT,
  "undoExpiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TotpCredential_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TotpCredential_userId_key" ON "TotpCredential"("userId");
CREATE UNIQUE INDEX "TotpCredential_undoTokenHash_key" ON "TotpCredential"("undoTokenHash");
ALTER TABLE "TotpCredential" ADD CONSTRAINT "TotpCredential_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RecoveryCode" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "setId" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RecoveryCode_codeHash_key" ON "RecoveryCode"("codeHash");
CREATE INDEX "RecoveryCode_userId_idx" ON "RecoveryCode"("userId");
ALTER TABLE "RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only sign-in reads these. The other roles get no access at all.
ALTER TABLE "TotpCredential" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RecoveryCode" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "TotpCredential", "RecoveryCode" TO familia_system;
CREATE POLICY totp_credential_system ON "TotpCredential" TO familia_system
  USING (true) WITH CHECK (true);
CREATE POLICY recovery_code_system ON "RecoveryCode" TO familia_system
  USING (true) WITH CHECK (true);

-- ─── Challenges for a known person ────────────────────────────────────
-- A challenge is either for an emailed code, and has its hash, or for a code
-- from the authenticator app, and has the person.
ALTER TABLE "AuthChallenge" ADD COLUMN "userId" TEXT;
ALTER TABLE "AuthChallenge" ALTER COLUMN "codeHash" DROP NOT NULL;
ALTER TABLE "AuthChallenge" ADD CONSTRAINT "AuthChallenge_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuthChallenge" ADD CONSTRAINT "AuthChallenge_code_or_user_check"
  CHECK (num_nonnulls("codeHash", "userId") = 1);
CREATE INDEX "AuthChallenge_userId_createdAt_idx" ON "AuthChallenge"("userId", "createdAt");

-- ─── Sessions ─────────────────────────────────────────────────────────
-- Null for the sessions that exist now: the first sensitive action asks who it is.
ALTER TABLE "Session" ADD COLUMN "freshAuthAt" TIMESTAMP(3);
ALTER TABLE "Session" ADD COLUMN "deviceIdHash" TEXT;
