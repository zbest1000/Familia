-- Someone who would rather not say their gender has answered. An empty "genderIdentity"
-- alone means that they did not.
ALTER TABLE "User"
  ADD COLUMN "genderDeclined" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "User_genderDeclined_check"
    CHECK (NOT ("genderDeclined" AND "genderIdentity" IS NOT NULL));
