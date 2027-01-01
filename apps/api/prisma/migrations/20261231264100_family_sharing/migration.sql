-- Sharing health records inside a family, by choice. By default nobody sees anything.
--
-- A person chooses kinds of records for a whole family, or for one member. What they chose for
-- one member always counts instead of what they chose for a family, whether it is more or less.
-- A sensitive record is never part of a kind. It is shared only if it was chosen by itself, for
-- one member.
--
-- Like the tables of families, these three have no grants and no policies: nobody reads a row.
-- The functions below are the only way in, and each one checks app.current_user_id() itself.
-- Whoever is refused gets the same answer as for a stranger.

CREATE TABLE "SharingChoice" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "familyId" TEXT,
  "readerId" TEXT,
  "kinds" TEXT[],
  "notes" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SharingChoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SharingChoice_for_one" CHECK (num_nonnulls("familyId", "readerId") = 1),
  CONSTRAINT "SharingChoice_not_myself" CHECK ("readerId" <> "userId"),
  -- The period calendar, a pregnancy, documents and all else can't be shared, whatever asks.
  CONSTRAINT "SharingChoice_kinds" CHECK ("kinds" IS NOT NULL
    AND array_position("kinds", NULL) IS NULL
    AND "kinds" <@ ARRAY[
      'conditions', 'medications', 'allergies', 'vaccines', 'visits', 'lab_results',
      'measurements', 'check_ins', 'emergency_card'
    ]),
  CONSTRAINT "SharingChoice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SharingChoice_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "Family"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SharingChoice_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "SharingChoice_userId_familyId_key" ON "SharingChoice"("userId", "familyId");
CREATE UNIQUE INDEX "SharingChoice_userId_readerId_key" ON "SharingChoice"("userId", "readerId");
CREATE INDEX "SharingChoice_familyId_idx" ON "SharingChoice"("familyId");
CREATE INDEX "SharingChoice_readerId_idx" ON "SharingChoice"("readerId");

-- Whom a choice for a family is for: the members that the person saw when they made it. Someone
-- who joins later, or comes back, is not in it until the person says so.
CREATE TABLE "SharingIncluded" (
  "choiceId" TEXT NOT NULL,
  "readerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SharingIncluded_pkey" PRIMARY KEY ("choiceId", "readerId"),
  CONSTRAINT "SharingIncluded_choiceId_fkey" FOREIGN KEY ("choiceId")
    REFERENCES "SharingChoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SharingIncluded_readerId_fkey" FOREIGN KEY ("readerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SharingIncluded_readerId_idx" ON "SharingIncluded"("readerId");

-- A sensitive record that was chosen by itself, for one member.
CREATE TABLE "SharingItem" (
  "choiceId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SharingItem_pkey" PRIMARY KEY ("choiceId", "kind", "recordId"),
  -- The kinds that have sensitive records.
  CONSTRAINT "SharingItem_kind" CHECK ("kind" IN (
    'conditions', 'medications', 'allergies', 'vaccines', 'visits', 'lab_results'
  )),
  CONSTRAINT "SharingItem_choiceId_fkey" FOREIGN KEY ("choiceId")
    REFERENCES "SharingChoice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SharingItem_recordId_idx" ON "SharingItem"("recordId");

ALTER TABLE "SharingChoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SharingIncluded" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SharingItem" ENABLE ROW LEVEL SECURITY;

-- ─── Who may see what ──────────────────────────────────────────────────────

-- Whether the two are members of the same open family, with no block in either direction.
CREATE FUNCTION app.is_connected(one text, other text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT one <> other AND NOT app.has_block_between(one, other) AND EXISTS (
    SELECT 1 FROM public."FamilyMember" m
    WHERE m."userId" = one
      AND app.is_family_member(m."familyId", one)
      AND app.is_family_member(m."familyId", other)
  );
$$;

-- What one person chose that another may see now: a row for each kind. `whole` is false if only
-- single sensitive records of it were chosen. No row at all unless the two are connected.
--
-- The one place that decides it. What the reader gets, what the owner sees as a preview, and
-- the lists of both ask it.
CREATE FUNCTION app.sharing_between(owner_id text, reader_id text)
RETURNS TABLE ("choiceId" text, kind text, whole boolean, notes boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  WITH personal AS (
    SELECT c.* FROM public."SharingChoice" c
    WHERE c."userId" = owner_id AND c."readerId" = reader_id
  ), whole_kind AS (
    SELECT p.id, k.kind, p.notes FROM personal p CROSS JOIN LATERAL unnest(p.kinds) k(kind)
    UNION ALL
    SELECT NULL, k.kind, bool_or(c.notes)
    FROM public."SharingChoice" c
    JOIN public."SharingIncluded" i ON i."choiceId" = c.id AND i."readerId" = reader_id
    CROSS JOIN LATERAL unnest(c.kinds) k(kind)
    WHERE c."userId" = owner_id
      AND app.is_family_member(c."familyId", owner_id)
      AND app.is_family_member(c."familyId", reader_id)
      AND NOT EXISTS (SELECT 1 FROM personal)
    GROUP BY k.kind
  )
  SELECT w.id, w.kind, true, w.notes FROM whole_kind w WHERE app.is_connected(owner_id, reader_id)
  UNION ALL
  SELECT DISTINCT p.id, i.kind, false, p.notes
  FROM personal p JOIN public."SharingItem" i ON i."choiceId" = p.id
  WHERE app.is_connected(owner_id, reader_id) AND i.kind <> ALL (p.kinds);
$$;

-- As much of a date as is known: "2019", "2019-06" or "2019-06-14".
CREATE FUNCTION app.known_date(moment timestamp, known text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT to_char(moment, CASE known
    WHEN 'year' THEN 'YYYY' WHEN 'month' THEN 'YYYY-MM' ELSE 'YYYY-MM-DD' END)
$$;

-- Whether a record can be shared at all: it is current, and nobody has to check it first. The one
-- rule for what a reader gets, for the sensitive records to choose from, and for when a choice of
-- one ends. `verification` is NULL for a kind that has none.
CREATE FUNCTION app.can_be_shared(kind text, status text, verification text, source text)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT source NOT IN ('ocr_extracted_pending', 'fhir_import_pending') AND CASE
    WHEN kind IN ('conditions', 'medications', 'allergies')
      THEN app.is_against_none(status, verification)
    WHEN kind = 'vaccines' THEN status IN ('completed', 'unknown')
    ELSE status NOT IN ('cancelled', 'entered_in_error')
  END
$$;

-- What the API makes the marks from, such as "one of several possible diagnoses": what a reader
-- must know about a record before relying on it. See recordMarks() in @familia/domain. The API
-- gives the reader only the marks.
CREATE FUNCTION app.basis_of(status text, verification text, source text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'status', status, 'verificationStatus', verification, 'source', source
  ))
$$;

-- Whether one record that can be shared goes along: it is either not sensitive and of a kind that
-- was chosen, or sensitive and chosen by itself.
CREATE FUNCTION app.is_shared(
  choice_id text, kind text, whole boolean, record_id text, sensitivity text
) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT CASE WHEN sensitivity = 'standard' THEN whole ELSE EXISTS (
      SELECT 1 FROM public."SharingItem" i
      WHERE i."choiceId" = choice_id AND i.kind = is_shared.kind AND i."recordId" = record_id
    ) END
$$;

-- The emergency card as it is, but never a birth date, and never a sensitive record: the person
-- said yes to those for an emergency, and not for this. app.emergency_card_view() decides which
-- records are on it. It is asked for one at a time, to know which one an answer is about.
CREATE FUNCTION app.shared_card(owner_id text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  WITH card AS (
    SELECT c.choice, c."updatedAt" FROM public."EmergencyCard" c WHERE c."userId" = owner_id
  ), item AS (
    SELECT i.value->>'kind' AS kind, i.value->>'id' AS id, i.ordinality AS place,
      app.emergency_card_view(owner_id, jsonb_set(card.choice, '{items}',
        jsonb_build_array(i.value || '{"sensitive": false}')), card."updatedAt") AS alone
    FROM card CROSS JOIN LATERAL jsonb_array_elements(card.choice->'items')
      WITH ORDINALITY i
  ), basis AS (
    SELECT 'allergy' AS kind, r.id, app.basis_of(r.status, r."verificationStatus", r.source) AS basis
    FROM public."Allergy" r WHERE r."userId" = owner_id
    UNION ALL
    SELECT 'medication', r.id, app.basis_of(r.status, NULL, r.source)
    FROM public."Medication" r WHERE r."userId" = owner_id
    UNION ALL
    SELECT 'condition', r.id, app.basis_of(r.status, r."verificationStatus", r.source)
    FROM public."Condition" r WHERE r."userId" = owner_id
  ), shown AS (
    SELECT item.kind, item.place,
      one.value || jsonb_build_object('basis', basis.basis) AS record
    FROM item JOIN basis USING (kind, id)
    CROSS JOIN LATERAL jsonb_array_elements(
      (item.alone->'allergies') || (item.alone->'medications') || (item.alone->'conditions')
    ) one
  )
  SELECT jsonb_build_object(
    'bloodType', card.choice->'bloodType',
    'allergies', coalesce((SELECT jsonb_agg(record ORDER BY place) FROM shown
      WHERE kind = 'allergy'), '[]'),
    'medications', coalesce((SELECT jsonb_agg(record ORDER BY place) FROM shown
      WHERE kind = 'medication'), '[]'),
    'conditions', coalesce((SELECT jsonb_agg(record ORDER BY place) FROM shown
      WHERE kind = 'condition'), '[]'),
    'contacts', card.choice->'contacts'
  ) FROM card;
$$;

-- What the reader sees of one kind, or NULL if that kind isn't shared with them. At most 100
-- records, the newest; `more` says that there are others. No IDs, no documents, no original
-- FHIR resource. Notes, and the reasons that a person wrote, only if they chose notes too.
CREATE FUNCTION app.shared_records(owner_id text, reader_id text, of_kind text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  WITH access AS (
    SELECT * FROM app.sharing_between(owner_id, reader_id) s WHERE s.kind = of_kind
  ), found AS (
    SELECT jsonb_build_object(
      'name', r.name, 'status', r.status, 'severity', r.severity,
      'basis', app.basis_of(r.status, r."verificationStatus", r.source),
      'since', app.known_date(r."onsetDate", r."onsetDatePrecision"),
      'notes', CASE WHEN a.notes THEN r.notes END
    ) AS record, r."createdAt" AS moment, r.id
    FROM access a JOIN public."Condition" r ON r."userId" = owner_id
    WHERE a.kind = 'conditions' AND app.can_be_shared(a.kind, r.status, r."verificationStatus", r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'name', r.name, 'status', r.status, 'doseText', r."doseText", 'doseValue', r."doseValue",
      'basis', app.basis_of(r.status, NULL, r.source),
      'doseUnit', r."doseUnit", 'route', r.route, 'frequency', r."frequencyText",
      'since', app.known_date(r."startDate", r."startDatePrecision"),
      'reason', CASE WHEN a.notes THEN r.reason END,
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."createdAt", r.id
    FROM access a JOIN public."Medication" r ON r."userId" = owner_id
    WHERE a.kind = 'medications' AND app.can_be_shared(a.kind, r.status, NULL, r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'name', r.allergen, 'status', r.status, 'reaction', r.reaction, 'severity', r.severity,
      'basis', app.basis_of(r.status, r."verificationStatus", r.source),
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."createdAt", r.id
    FROM access a JOIN public."Allergy" r ON r."userId" = owner_id
    WHERE a.kind = 'allergies' AND app.can_be_shared(a.kind, r.status, r."verificationStatus", r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'name', r.name, 'date', app.known_date(r."administeredAt", r."administeredAtPrecision"),
      'basis', app.basis_of(r.status, NULL, r.source),
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."administeredAt", r.id
    FROM access a JOIN public."Immunization" r ON r."userId" = owner_id
    WHERE a.kind = 'vaccines' AND app.can_be_shared(a.kind, r.status, NULL, r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'type', r.type, 'status', r.status,
      'basis', app.basis_of(r.status, NULL, r.source),
      -- On the day that it was there.
      'date', app.known_date(
        r."startTime" + make_interval(mins => coalesce(r."startOffsetMinutes", 0)),
        r."startTimePrecision"),
      'provider', r."providerName", 'facility', r."facilityName",
      'reason', CASE WHEN a.notes THEN r.reason END,
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."startTime", r.id
    FROM access a JOIN public."Encounter" r ON r."userId" = owner_id
    WHERE a.kind = 'visits' AND app.can_be_shared(a.kind, r.status, NULL, r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'name', r.name, 'status', r.status, 'value', r.value, 'unit', r.unit,
      'basis', app.basis_of(r.status, NULL, r.source),
      'referenceRange', r."referenceRange", 'flag', r.flag, 'panel', r.panel,
      'date', app.known_date(r."takenOn", r."takenOnPrecision"),
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."takenOn", r.id
    FROM access a JOIN public."LabResult" r ON r."userId" = owner_id
    WHERE a.kind = 'lab_results' AND app.can_be_shared(a.kind, r.status, NULL, r.source)
      AND app.is_shared(a."choiceId", a.kind, a.whole, r.id, r.sensitivity)
    UNION ALL
    SELECT jsonb_build_object(
      'kind', r.kind, 'value', r.value, 'secondValue', r."secondValue", 'unit', r.unit,
      'date', to_char(r."measuredOn", 'YYYY-MM-DD'),
      'notes', CASE WHEN a.notes THEN r.notes END
    ), r."measuredOn", r.id
    FROM access a JOIN public."Measurement" r ON r."userId" = owner_id
    WHERE a.kind = 'measurements'
      AND r.source NOT IN ('ocr_extracted_pending', 'fhir_import_pending')
    UNION ALL
    SELECT jsonb_build_object(
      'at', to_char(r."scoredAt", 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'physical', r.physical, 'mental', r.mental, 'energy', r.energy, 'pain', r.pain,
      'symptoms', to_jsonb(r.symptoms),
      'notes', CASE WHEN a.notes THEN r."freeText" END
    ), r."scoredAt", r.id
    FROM access a JOIN public."CheckIn" r ON r."userId" = owner_id
    WHERE a.kind = 'check_ins'
    UNION ALL
    SELECT app.shared_card(owner_id), c."updatedAt", c.id
    FROM access a JOIN public."EmergencyCard" c ON c."userId" = owner_id
    WHERE a.kind = 'emergency_card'
  ), newest AS (
    SELECT * FROM found ORDER BY moment DESC NULLS LAST, id LIMIT 100
  )
  SELECT jsonb_build_object(
    'records', coalesce(
      (SELECT jsonb_agg(record ORDER BY moment DESC NULLS LAST, id) FROM newest), '[]'),
    'more', (SELECT count(*) > 100 FROM found)
  )
  WHERE EXISTS (SELECT 1 FROM access);
$$;

-- ─── What I share ──────────────────────────────────────────────────────────

-- My own choices, as I made them. Only for families that I am in and people I am connected with.
CREATE FUNCTION app.my_sharing()
RETURNS TABLE (
  "familyId" text, "readerId" text, kinds text[], notes boolean, people text[], items jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT c."familyId", c."readerId", c.kinds, c.notes,
    ARRAY(
      SELECT i."readerId" FROM public."SharingIncluded" i
      JOIN public."FamilyMember" m ON m."familyId" = c."familyId" AND m."userId" = i."readerId"
      WHERE i."choiceId" = c.id AND app.is_connected(c."userId", i."readerId")
        AND app.is_family_member(c."familyId", i."readerId")
      ORDER BY m."joinedAt", m."userId"
    ),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind', i.kind, 'id', i."recordId")
        ORDER BY i.kind, i."recordId")
      FROM public."SharingItem" i WHERE i."choiceId" = c.id
    ), '[]')
  FROM public."SharingChoice" c
  WHERE c."userId" = app.current_user_id()
    AND CASE WHEN c."readerId" IS NULL THEN app.is_family_member(c."familyId", c."userId")
      ELSE app.is_connected(c."userId", c."readerId") END
  ORDER BY c."createdAt", c.id;
$$;

-- My sensitive records that can be shared one by one, with enough to tell them apart.
CREATE FUNCTION app.sensitive_to_share()
RETURNS TABLE (kind text, id text, name text, "visitType" text, date text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.kind, r.id, r.name, r."visitType", r.date FROM (
    SELECT 'conditions' AS kind, c.id, c.name, NULL AS "visitType", NULL AS date,
      c."createdAt", c.sensitivity, c.status, c."verificationStatus" AS verification, c.source
    FROM public."Condition" c WHERE c."userId" = app.current_user_id()
    UNION ALL
    SELECT 'medications', m.id, m.name, NULL, NULL,
      m."createdAt", m.sensitivity, m.status, NULL, m.source
    FROM public."Medication" m WHERE m."userId" = app.current_user_id()
    UNION ALL
    SELECT 'allergies', a.id, a.allergen, NULL, NULL,
      a."createdAt", a.sensitivity, a.status, a."verificationStatus", a.source
    FROM public."Allergy" a WHERE a."userId" = app.current_user_id()
    UNION ALL
    SELECT 'vaccines', i.id, i.name, NULL,
      app.known_date(i."administeredAt", i."administeredAtPrecision"),
      i."createdAt", i.sensitivity, i.status, NULL, i.source
    FROM public."Immunization" i WHERE i."userId" = app.current_user_id()
    UNION ALL
    SELECT 'visits', e.id, coalesce(nullif(e."providerName", ''), nullif(e."facilityName", '')),
      e.type, app.known_date(
        e."startTime" + make_interval(mins => coalesce(e."startOffsetMinutes", 0)),
        e."startTimePrecision"),
      e."createdAt", e.sensitivity, e.status, NULL, e.source
    FROM public."Encounter" e WHERE e."userId" = app.current_user_id()
    UNION ALL
    SELECT 'lab_results', l.id, l.name, NULL, app.known_date(l."takenOn", l."takenOnPrecision"),
      l."createdAt", l.sensitivity, l.status, NULL, l.source
    FROM public."LabResult" l WHERE l."userId" = app.current_user_id()
  ) r
  WHERE r.sensitivity <> 'standard'
    AND app.can_be_shared(r.kind, r.status, r.verification, r.source)
  ORDER BY r.kind, r."createdAt", r.id;
$$;

-- For a family: which kinds, and for whom of the members I saw. No kinds ends it. The locks are
-- those of leaving, removing and blocking, in the same order, so one can't slip in between.
CREATE FUNCTION app.share_with_family(
  family_id text, new_kinds text[], with_notes boolean, people text[]
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  choice text;
  person text;
BEGIN
  IF NOT app.lock_my_family(family_id, false) THEN RETURN false; END IF;
  SELECT c.id INTO choice FROM public."SharingChoice" c
  WHERE c."userId" = me AND c."familyId" = family_id;

  -- Also those who are in it now, because a read holds the same lock.
  FOR person IN
    SELECT DISTINCT p FROM (
      SELECT unnest(people) AS p
      UNION SELECT i."readerId" FROM public."SharingIncluded" i WHERE i."choiceId" = choice
    ) all_of_them
    WHERE p <> me
    ORDER BY p
  LOOP
    PERFORM app.lock_two_people(me, person);
  END LOOP;

  DELETE FROM public."SharingChoice" WHERE id = choice;
  IF cardinality(new_kinds) = 0 THEN RETURN true; END IF;
  choice := gen_random_uuid()::text;
  INSERT INTO public."SharingChoice" (id, "userId", "familyId", kinds, notes, "createdAt", "updatedAt")
  VALUES (choice, me, family_id, ARRAY(SELECT DISTINCT unnest(new_kinds) ORDER BY 1), with_notes,
    timezone('UTC', now()), timezone('UTC', now()));
  -- Someone who left, or with a block between us, is left out without a word.
  INSERT INTO public."SharingIncluded" ("choiceId", "readerId", "createdAt")
  SELECT DISTINCT choice, p, timezone('UTC', now()) FROM unnest(people) p
  WHERE app.is_family_member(family_id, p) AND app.is_connected(me, p);
  RETURN true;
END;
$$;

-- For one member: instead of what I share with a family, also if it is nothing. `items` are
-- sensitive records, as {"kind", "id"}. If one of them can't be shared, nothing is saved.
--
-- 'not_found' for someone I am not connected with, 'items_changed', or 'saved'.
CREATE FUNCTION app.share_with_person(
  person text, new_kinds text[], with_notes boolean, new_items jsonb
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  choice text := gen_random_uuid()::text;
BEGIN
  IF NOT app.lock_connection(person) THEN RETURN 'not_found'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(new_items) i
    WHERE NOT EXISTS (
      SELECT 1 FROM app.sensitive_to_share() s WHERE s.kind = i->>'kind' AND s.id = i->>'id'
    )
  ) THEN RETURN 'items_changed'; END IF;

  DELETE FROM public."SharingChoice" c WHERE c."userId" = me AND c."readerId" = person;
  INSERT INTO public."SharingChoice" (id, "userId", "readerId", kinds, notes, "createdAt", "updatedAt")
  VALUES (choice, me, person, ARRAY(SELECT DISTINCT unnest(new_kinds) ORDER BY 1), with_notes,
    timezone('UTC', now()), timezone('UTC', now()));
  INSERT INTO public."SharingItem" ("choiceId", kind, "recordId", "createdAt")
  SELECT DISTINCT choice, i->>'kind', i->>'id', timezone('UTC', now())
  FROM jsonb_array_elements(new_items) i;
  RETURN 'saved';
END;
$$;

-- Takes back what I chose for one member. What I share with a family then counts for them, if
-- they are included in it.
CREATE FUNCTION app.share_as_family(person text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF NOT app.lock_connection(person) THEN RETURN false; END IF;
  DELETE FROM public."SharingChoice" c
  WHERE c."userId" = app.current_user_id() AND c."readerId" = person;
  RETURN true;
END;
$$;

-- All of it, with everyone, at once.
CREATE FUNCTION app.stop_sharing() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$ DELETE FROM public."SharingChoice" WHERE "userId" = app.current_user_id() $$;

-- What one member sees of one kind. NULL if it isn't shared with them.
CREATE FUNCTION app.preview_shared(person text, of_kind text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$ SELECT app.shared_records(app.current_user_id(), person, of_kind) $$;

-- Who looked at what, newest first. The name only of someone I am connected with now: a block
-- or leaving takes it away here too.
CREATE FUNCTION app.sharing_views(max_rows integer)
RETURNS TABLE ("firstName" text, "lastName" text, kind text, "viewedAt" timestamp(3))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT p."firstName", p."lastName", e.metadata->>'kind', e."createdAt"
  FROM public."AuditEntry" e
  LEFT JOIN app.connected_people() p ON p."userId" = e."actorUserId"
  WHERE e."targetUserId" = app.current_user_id() AND e."eventType" = 'sharing.viewed'
  ORDER BY e."createdAt" DESC, e."eventId"
  LIMIT least(max_rows, 200);
$$;

-- ─── What others share with me ─────────────────────────────────────────────

-- Nothing of someone whose own account isn't open now: they took back their agreement, or may
-- not use the app.
CREATE FUNCTION app.can_be_read(person text, terms_versions text[], health_versions text[])
RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  SELECT app.account_state(person, terms_versions, health_versions) = 'ready'
    AND EXISTS (SELECT 1 FROM public."User" u WHERE u.id = person AND u."deletedAt" IS NULL)
$$;

CREATE FUNCTION app.shared_with_me(terms_versions text[], health_versions text[])
RETURNS TABLE ("userId" text, "firstName" text, "lastName" text, kinds text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT p."userId", p."firstName", p."lastName", s.kinds
  FROM app.connected_people() p
  CROSS JOIN LATERAL (
    SELECT array_agg(b.kind ORDER BY b.kind) AS kinds
    FROM app.sharing_between(p."userId", app.current_user_id()) b
  ) s
  WHERE s.kinds IS NOT NULL AND app.can_be_read(p."userId", terms_versions, health_versions)
  ORDER BY p."firstName", p."userId";
$$;

-- One kind of what someone shares with me. Reading it and writing down that I did are one step:
-- without the entry in their log there is no answer. NULL for a stranger, someone who shares
-- nothing or not this, and everyone else.
CREATE FUNCTION app.read_shared(
  person text, of_kind text, terms_versions text[], health_versions text[]
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  me text := app.current_user_id();
  answer jsonb;
BEGIN
  IF NOT app.lock_connection(person)
    OR NOT app.can_be_read(person, terms_versions, health_versions) THEN RETURN NULL; END IF;
  answer := app.shared_records(person, me, of_kind);
  IF answer IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public."AuditEntry" (
    "eventId", "eventType", "subjectId", "actorUserId", "targetUserId", metadata,
    "policyVersion", "requestSource", "createdAt"
  ) VALUES (gen_random_uuid()::text, 'sharing.viewed', person, me, person,
    jsonb_build_object('kind', of_kind), app.policy_version(), 'api', timezone('UTC', now()));
  RETURN answer;
END;
$$;

-- ─── What ends it ──────────────────────────────────────────────────────────

-- As before, and also what the two chose to share with each other. That goes without an entry in
-- the log: one that no leaving explains would tell a person that they were blocked. Undoing a
-- block brings none of it back.
CREATE OR REPLACE FUNCTION app.revoke_between(one text, other text) RETURNS jsonb
LANGUAGE sql SET search_path = pg_catalog, pg_temp
AS $$
  WITH between_them AS (
    SELECT id, state FROM public."ConsentGrant"
    WHERE state NOT IN ('expired', 'revoked', 'superseded', 'declined')
      AND ("grantorUserId", "recipientUserId") IN ((one, other), (other, one))
    ORDER BY id FOR UPDATE
  ), now_revoked AS (
    UPDATE public."ConsentGrant" g
    SET state = 'revoked', "updatedAt" = timezone('UTC', now())
    FROM between_them
    WHERE g.id = between_them.id
    RETURNING g.id, between_them.state
  ), written AS (
    INSERT INTO public."AuditEntry" (
      "eventId", "eventType", "subjectId", "targetUserId", "fromState", "toState", metadata,
      "policyVersion", "requestSource", "createdAt"
    )
    SELECT gen_random_uuid()::text, 'consent.revoked', id, person, state, 'revoked',
      '{"reason": "no_shared_family"}', app.policy_version(), 'api', timezone('UTC', now())
    FROM now_revoked CROSS JOIN unnest(ARRAY[one, other]) person
  ), choices_gone AS (
    DELETE FROM public."SharingChoice"
    WHERE ("userId", "readerId") IN ((one, other), (other, one))
  ), included_gone AS (
    DELETE FROM public."SharingIncluded" i USING public."SharingChoice" c
    WHERE c.id = i."choiceId" AND (c."userId", i."readerId") IN ((one, other), (other, one))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'state', state)), '[]') FROM now_revoked;
$$;

-- Someone who is no longer in a family is out of what its members share with it, and so is what
-- they shared with it. If they come back, they start with nothing.
CREATE FUNCTION app.end_family_sharing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  DELETE FROM public."SharingChoice" WHERE "familyId" = NEW."familyId" AND "userId" = NEW."userId";
  DELETE FROM public."SharingIncluded" i USING public."SharingChoice" c
  WHERE c.id = i."choiceId" AND c."familyId" = NEW."familyId" AND i."readerId" = NEW."userId";
  RETURN NULL;
END;
$$;
CREATE TRIGGER end_family_sharing AFTER UPDATE OF state ON "FamilyMember"
  FOR EACH ROW WHEN (OLD.state = 'member' AND NEW.state <> 'member')
  EXECUTE FUNCTION app.end_family_sharing();

-- A record that is gone, not sensitive any more or not current any more is not chosen by itself any
-- more. So the person's choice never has one that they can't see in their list, and none comes back
-- to a reader without a new choice, if it is sensitive or current again later.
CREATE FUNCTION app.end_item_sharing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.sensitivity <> 'standard' AND app.can_be_shared(
    TG_ARGV[0], NEW.status, to_jsonb(NEW)->>'verificationStatus', NEW.source
  ) THEN RETURN NULL; END IF;
  DELETE FROM public."SharingItem" WHERE "recordId" = OLD.id AND kind = TG_ARGV[0];
  RETURN NULL;
END;
$$;

DO $$
DECLARE
  one record;
BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('Condition', 'conditions'), ('Medication', 'medications'), ('Allergy', 'allergies'),
    ('Immunization', 'vaccines'), ('Encounter', 'visits'), ('LabResult', 'lab_results')
  ) kinds (table_name, kind) LOOP
    EXECUTE format('CREATE TRIGGER end_item_sharing AFTER UPDATE OR DELETE ON public.%I
      FOR EACH ROW WHEN (OLD.sensitivity <> ''standard'')
      EXECUTE FUNCTION app.end_item_sharing(%L)', one.table_name, one.kind);
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION
  app.is_connected(text, text),
  app.sharing_between(text, text),
  app.known_date(timestamp, text),
  app.is_shared(text, text, boolean, text, text),
  app.can_be_shared(text, text, text, text),
  app.basis_of(text, text, text),
  app.shared_card(text),
  app.shared_records(text, text, text),
  app.my_sharing(),
  app.sensitive_to_share(),
  app.share_with_family(text, text[], boolean, text[]),
  app.share_with_person(text, text[], boolean, jsonb),
  app.share_as_family(text),
  app.stop_sharing(),
  app.preview_shared(text, text),
  app.sharing_views(integer),
  app.can_be_read(text, text[], text[]),
  app.shared_with_me(text[], text[]),
  app.read_shared(text, text, text[], text[]),
  app.end_family_sharing(),
  app.end_item_sharing()
FROM PUBLIC;
GRANT EXECUTE ON FUNCTION
  app.my_sharing(),
  app.sensitive_to_share(),
  app.share_with_family(text, text[], boolean, text[]),
  app.share_with_person(text, text[], boolean, jsonb),
  app.share_as_family(text),
  app.stop_sharing(),
  app.preview_shared(text, text),
  app.sharing_views(integer),
  app.shared_with_me(text[], text[]),
  app.read_shared(text, text, text[], text[])
TO familia_app;
