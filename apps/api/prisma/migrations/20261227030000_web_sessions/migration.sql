-- Web sessions, held in a cookie.
--
-- The two kinds of token are kept in separate columns, each with its own unique
-- index, so a lookup for one can never find the other: a web cookie does not
-- work as a phone's refresh token, nor the reverse.
--
-- The existing grants and policies on "Session" cover the new column.
ALTER TABLE "Session" ADD COLUMN "webTokenHash" TEXT;
ALTER TABLE "Session" ALTER COLUMN "refreshTokenHash" DROP NOT NULL;

CREATE UNIQUE INDEX "Session_webTokenHash_key" ON "Session"("webTokenHash");

ALTER TABLE "Session" ADD CONSTRAINT "Session_one_token_check"
  CHECK (num_nonnulls("refreshTokenHash", "webTokenHash") = 1);
