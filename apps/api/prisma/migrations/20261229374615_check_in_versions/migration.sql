-- When a check-in was last changed. A correction names the version that it was made from, so
-- that it never undoes one from another page. Nobody could correct one before this.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CheckIn" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "CheckIn" SET "updatedAt" = "createdAt";
