-- Whether the person corrected it on its own page. The form that made it may not know that, and
-- must not put its answers in place of the corrected ones. Nobody could correct one before this.
SET LOCAL lock_timeout = '5s';
ALTER TABLE "CheckIn" ADD COLUMN "corrected" BOOLEAN NOT NULL DEFAULT false;
