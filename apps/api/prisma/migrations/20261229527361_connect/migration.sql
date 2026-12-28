-- Connections to hospital and laboratory systems, and what was brought in from them.

CREATE TABLE "HealthConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "accessTokenEnc" TEXT NOT NULL,
    "refreshTokenEnc" TEXT,
    "tokenEndsAt" TIMESTAMP(3),
    "patientEnc" TEXT NOT NULL,
    "personConfirmedAt" TIMESTAMP(3),
    "importStartedAt" TIMESTAMP(3),
    "lastImportAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HealthConnection_pkey" PRIMARY KEY ("id"),
    -- Only what encryptField() returns. A token in plain text is a mistake in our code.
    CONSTRAINT "HealthConnection_encrypted_check" CHECK (
      "accessTokenEnc" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'
      AND "refreshTokenEnc" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'
      AND "patientEnc" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'
    )
);
CREATE UNIQUE INDEX "HealthConnection_userId_system_key" ON "HealthConnection"("userId", "system");
ALTER TABLE "HealthConnection" ADD CONSTRAINT "HealthConnection_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One sign-in at such a system that was started here and has not come back yet.
CREATE TABLE "ConnectionAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "system" TEXT NOT NULL,
    "stateHash" TEXT NOT NULL,
    "verifierEnc" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConnectionAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ConnectionAttempt_encrypted_check"
      CHECK ("verifierEnc" ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
);
CREATE UNIQUE INDEX "ConnectionAttempt_stateHash_key" ON "ConnectionAttempt"("stateHash");
CREATE INDEX "ConnectionAttempt_userId_idx" ON "ConnectionAttempt"("userId");
ALTER TABLE "ConnectionAttempt" ADD CONSTRAINT "ConnectionAttempt_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What was brought in before, as a hash of its address there. If the record is gone, the
-- person removed it, and it must not come back.
CREATE TABLE "ImportedItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "itemHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportedItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ImportedItem_userId_itemHash_key" ON "ImportedItem"("userId", "itemHash");
ALTER TABLE "ImportedItem" ADD CONSTRAINT "ImportedItem_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The person alone. Nothing for family members, the worker or the system role.
ALTER TABLE "HealthConnection" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON "HealthConnection" TO familia_app;
CREATE POLICY health_connection_self ON "HealthConnection" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "ConnectionAttempt" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON "ConnectionAttempt" TO familia_app;
CREATE POLICY connection_attempt_self ON "ConnectionAttempt" TO familia_app
  USING ("userId" = app.current_user_id());

ALTER TABLE "ImportedItem" ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON "ImportedItem" TO familia_app;
CREATE POLICY imported_item_self ON "ImportedItem" TO familia_app
  USING ("userId" = app.current_user_id());
