-- Who of two people blocked the other first, ever. It does not change when a block is undone or
-- made again: otherwise someone could undo and repeat their own, and learn from the warning
-- about the other person whether that person has blocked them too.

-- This also keeps new blocks waiting until everything below is in place.
ALTER TABLE "PersonBlock" DROP COLUMN "position";

-- One row for two people, and only for the functions below: nobody may read it, not even about
-- themselves. It has no time, as nothing needs one.
CREATE TABLE "FirstBlock" (
  "firstId" TEXT NOT NULL,
  "otherId" TEXT NOT NULL,

  CONSTRAINT "FirstBlock_pkey" PRIMARY KEY ("firstId","otherId")
);
CREATE INDEX "FirstBlock_otherId_idx" ON "FirstBlock"("otherId");
CREATE UNIQUE INDEX "FirstBlock_one_for_two_people" ON "FirstBlock"(
  least("firstId", "otherId"), greatest("firstId", "otherId")
);
ALTER TABLE "FirstBlock" ADD CONSTRAINT "FirstBlock_firstId_fkey"
  FOREIGN KEY ("firstId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FirstBlock" ADD CONSTRAINT "FirstBlock_otherId_fkey"
  FOREIGN KEY ("otherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FirstBlock" ENABLE ROW LEVEL SECURITY;

-- Blocks from before. Of two at the same time, the one of the person with the lower ID.
INSERT INTO "FirstBlock" ("firstId", "otherId")
SELECT DISTINCT ON (least("blockerId", "blockedId"), greatest("blockerId", "blockedId"))
  "blockerId", "blockedId"
FROM "PersonBlock"
ORDER BY least("blockerId", "blockedId"), greatest("blockerId", "blockedId"),
  "createdAt", "blockerId" COLLATE "C";

-- app.block_person() holds the lock on the two people when it saves a block, so of two at the
-- same moment one is first. A trigger, so that no way of saving a block can leave this out.
CREATE FUNCTION app.remember_first_block() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO public."FirstBlock" ("firstId", "otherId")
  VALUES (NEW."blockerId", NEW."blockedId")
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
CREATE TRIGGER person_block_remember_first AFTER INSERT ON "PersonBlock"
  FOR EACH ROW EXECUTE FUNCTION app.remember_first_block();

-- Whether to warn someone who blocked a person about them. Not if that person was the first of
-- the two and has a block now: a warning would say that they are there and only hidden. It
-- takes no account of the block of someone who was not the first, so the first learns nothing.
CREATE FUNCTION app.may_warn(blocker text, blocked text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public."FirstBlock" f
    JOIN public."PersonBlock" b
      ON b."blockerId" = f."firstId" AND b."blockedId" = f."otherId"
    WHERE f."firstId" = blocked AND f."otherId" = blocker
  );
$$;

-- As before, but by the first block ever, and always about whoever manages the family: the
-- link shows their name in any case.
CREATE OR REPLACE FUNCTION app.blocked_in(token_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.working_link(token_hash) link
    JOIN public."PersonBlock" b ON b."blockerId" = app.current_user_id()
    WHERE app.is_family_member(link.family_id, b."blockedId")
      AND NOT app.is_family_member(link.family_id, b."blockerId")
      AND (
        app.is_family_creator(link.family_id, b."blockedId")
        OR app.may_warn(b."blockerId", b."blockedId")
      )
  );
$$;

-- As before, but by the first block ever.
CREATE OR REPLACE FUNCTION app.warn_blockers(
  person text, about text, family_id text, but_not text
)
RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.add_notice(b."blockerId", about, family_id)
  FROM public."PersonBlock" b
  WHERE b."blockedId" = person AND b."blockerId" IS DISTINCT FROM but_not
    AND app.is_family_member(family_id, b."blockerId")
    AND (about = 'blocked_person_creator' OR app.may_warn(b."blockerId", person));
$$;

DROP FUNCTION app.blocked_first(text, text);

REVOKE EXECUTE ON FUNCTION
  app.remember_first_block(),
  app.may_warn(text, text)
FROM PUBLIC;
