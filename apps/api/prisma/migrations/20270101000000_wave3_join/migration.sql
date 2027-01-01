-- Joins what was built side by side: a teen's guardian learns which kinds of records the teen
-- shares with them, by the teen's own choices for sharing in a family. And what a doctor wrote
-- through a visit share says so wherever someone else sees it.
--
-- No function was replaced by two of those migrations. app.account_state() is the teen accounts'
-- one, and visit shares, reminders and sharing all ask it.

-- The kinds that my teen shares with me now, for the link with this ID. It decides nothing by
-- itself: app.sharing_between() does, as for everyone, so being the guardian gives no more. Empty
-- if they share nothing, have no family in common with me, one blocked the other, or if it is not
-- my teen any more.
CREATE FUNCTION app.my_teen_shares(
  link_id text, terms_versions text[], health_versions text[]
) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
AS $$
  SELECT coalesce(array_agg(s.kind ORDER BY s.kind), '{}')
  FROM public."GuardianLink" l
  CROSS JOIN LATERAL app.sharing_between(l."teenUserId", l."guardianUserId") s
  WHERE l.id = link_id AND l."guardianUserId" = app.current_user_id() AND l.state = 'active'
    AND app.age_group_of(l."teenUserId") = 'teen'
    AND app.age_group_of(l."guardianUserId") = 'adult'
    AND app.can_be_read(l."teenUserId", terms_versions, health_versions);
$$;

REVOKE EXECUTE ON FUNCTION app.my_teen_shares(text, text[], text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.my_teen_shares(text, text[], text[]) TO familia_app;

-- A record that a doctor wrote through a visit share says so on the emergency card, because we
-- don't know who wrote it. `fromClinician` is there only if it is true. Nothing else is new in
-- this function.
CREATE OR REPLACE FUNCTION app.emergency_card_view(person text, choice jsonb, changed_at timestamp)
RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp
AS $$
  WITH item AS (
    SELECT i.value->>'kind' AS kind, i.value->>'id' AS id, i.ordinality AS place,
      coalesce((i.value->>'sensitive')::boolean, false) AS yes
    FROM jsonb_array_elements(choice->'items') WITH ORDINALITY i
  ), allergy AS (
    SELECT a.*, item.place FROM item JOIN public."Allergy" a ON a.id = item.id
    WHERE item.kind = 'allergy' AND a."userId" = person
      AND app.is_against_none(a.status, a."verificationStatus")
      AND (item.yes OR a.sensitivity = 'standard')
      AND a.source NOT IN ('ocr_extracted_pending', 'fhir_import_pending')
  ), medication AS (
    SELECT m.*, item.place FROM item JOIN public."Medication" m ON m.id = item.id
    WHERE item.kind = 'medication' AND m."userId" = person
      AND app.is_against_none(m.status, NULL)
      AND (item.yes OR m.sensitivity = 'standard')
      AND m.source NOT IN ('ocr_extracted_pending', 'fhir_import_pending')
  ), condition AS (
    SELECT c.*, item.place FROM item JOIN public."Condition" c ON c.id = item.id
    WHERE item.kind = 'condition' AND c."userId" = person
      AND app.is_against_none(c.status, c."verificationStatus")
      AND (item.yes OR c.sensitivity = 'standard')
      AND c.source NOT IN ('ocr_extracted_pending', 'fhir_import_pending')
  )
  SELECT jsonb_build_object(
    'name', CASE WHEN (choice->>'showName')::boolean
      THEN concat_ws(' ', u."firstName", nullif(u."lastName", '')) END,
    'birthDate', CASE WHEN (choice->>'showBirthDate')::boolean
      THEN to_char(u."dateOfBirth", 'YYYY-MM-DD') END,
    'bloodType', choice->>'bloodType',
    'allergies', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', a.allergen, 'reaction', a.reaction, 'severity', a.severity, 'status', a.status
    ) || CASE WHEN a.source = 'clinician_reported'
      THEN '{"fromClinician": true}'::jsonb ELSE '{}' END ORDER BY a.place) FROM allergy a), '[]'),
    'medications', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', m.name, 'doseText', m."doseText", 'doseValue', m."doseValue",
      'doseUnit', m."doseUnit", 'route', m.route, 'frequency', m."frequencyText",
      'status', m.status
    ) || CASE WHEN m.source = 'clinician_reported'
      THEN '{"fromClinician": true}'::jsonb ELSE '{}' END ORDER BY m.place) FROM medication m), '[]'),
    'conditions', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', c.name, 'status', c.status
    ) || CASE WHEN c.source = 'clinician_reported'
      THEN '{"fromClinician": true}'::jsonb ELSE '{}' END ORDER BY c.place) FROM condition c), '[]'),
    'contacts', choice->'contacts',
    'country', u.country,
    'updatedAt', to_char(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  FROM public."User" u WHERE u.id = person;
$$;

-- The same for a measurement that someone shares: it has a basis now, as every other record. The
-- API makes the mark of it, and gives the reader only that. Nothing else is new in this function.
CREATE OR REPLACE FUNCTION app.shared_records(owner_id text, reader_id text, of_kind text) RETURNS jsonb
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
      'basis', app.basis_of(NULL, NULL, r.source),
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
