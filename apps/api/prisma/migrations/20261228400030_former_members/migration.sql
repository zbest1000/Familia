-- Someone who was in a family gets no warning about it. Otherwise a member could leave, open
-- its link, and learn that a person who is gone from their list is still there.

-- Whether this person was in the family and is not any more, however that ended. Someone who
-- only asked, was declined, or never confirmed a proposed family has no "joinedAt".
CREATE FUNCTION app.was_in_family(family_id text, person text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."FamilyMember" m
    WHERE m."familyId" = family_id AND m."userId" = person
      AND m.state = 'ended' AND m."joinedAt" IS NOT NULL
  );
$$;

-- Whether I was in the family that a link is for. It is about nobody else. False if the link
-- does not work.
CREATE FUNCTION app.was_member(token_hash text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM app.working_link(token_hash) link
    WHERE app.was_in_family(link.family_id, app.current_user_id())
  );
$$;

-- As before, but for someone who was in the family only about whoever manages it.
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
        OR (
          app.may_warn(b."blockerId", b."blockedId")
          AND NOT app.was_in_family(link.family_id, b."blockerId")
        )
      )
  );
$$;

REVOKE EXECUTE ON FUNCTION
  app.was_in_family(text, text),
  app.was_member(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.was_member(text) TO familia_app;
