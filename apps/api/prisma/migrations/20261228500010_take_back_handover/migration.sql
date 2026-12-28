-- Whoever manages a family can take back their offer to hand it over.
--
-- app.offer_family() is as in 20261228200010_families, except that it ends an earlier offer with
-- app.end_offer(). It keeps its rights.

-- Ends the open offer to take over a family, if there is one. Whoever was asked has nothing left
-- to answer, so a notice of it that they have not seen is not new any more.
CREATE FUNCTION app.end_offer(family_id text) RETURNS boolean
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  person text;
BEGIN
  UPDATE public."FamilyHandover" SET state = 'ended'
  WHERE "familyId" = family_id AND state = 'offered' RETURNING "toUserId" INTO person;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public."Notice" SET "seenAt" = timezone('UTC', now())
  WHERE "userId" = person AND kind = 'handover_offered'
    AND "familyId" = family_id AND "seenAt" IS NULL;
  RETURN true;
END;
$$;

-- Offers a member to take over a family that I manage, in place of any earlier offer. True
-- if they now have it.
CREATE OR REPLACE FUNCTION app.offer_family(family_id text, to_user_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN false;
  END IF;
  -- On its own, as in app.remove_member().
  IF to_user_id = app.current_user_id() OR NOT app.is_family_member(family_id, to_user_id) THEN
    RETURN false;
  END IF;
  PERFORM app.end_offer(family_id);
  -- Otherwise a "no" from before, which I have not looked at, would seem to be about this one.
  UPDATE public."Notice" SET "seenAt" = timezone('UTC', now())
  WHERE "userId" = app.current_user_id() AND kind = 'handover_declined'
    AND "familyId" = family_id AND "seenAt" IS NULL;
  INSERT INTO public."FamilyHandover" (id, "familyId", "toUserId", state, "createdAt")
  VALUES (gen_random_uuid()::text, family_id, to_user_id, 'offered', timezone('UTC', now()))
  ON CONFLICT ("familyId", "toUserId") DO UPDATE
  SET state = 'offered', "createdAt" = EXCLUDED."createdAt";
  PERFORM app.add_notice(to_user_id, 'handover_offered', family_id);
  RETURN true;
END;
$$;

-- Takes back the open offer to take over a family that I manage. NULL if I don't manage it, also
-- because they have accepted, or else whether there was one. Nobody is told.
CREATE FUNCTION app.take_back_offer(family_id text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_my_family(family_id, true) THEN
    RETURN NULL;
  END IF;
  RETURN app.end_offer(family_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION
  app.end_offer(text),
  app.take_back_offer(text)
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.take_back_offer(text) TO familia_app;
