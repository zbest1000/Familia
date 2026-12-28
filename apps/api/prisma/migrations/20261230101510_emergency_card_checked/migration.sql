-- A record that came from elsewhere and that its person has not checked is not on the emergency
-- card, also if it was chosen before: a stranger could not tell it from the others. It is back
-- once the person says that it is right. The sources are UNCHECKED_SOURCES in @familia/domain.
-- Nothing else is new in this function.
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
    ) ORDER BY a.place) FROM allergy a), '[]'),
    'medications', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', m.name, 'doseText', m."doseText", 'doseValue', m."doseValue",
      'doseUnit', m."doseUnit", 'route', m.route, 'frequency', m."frequencyText",
      'status', m.status
    ) ORDER BY m.place) FROM medication m), '[]'),
    'conditions', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'name', c.name, 'status', c.status
    ) ORDER BY c.place) FROM condition c), '[]'),
    'contacts', choice->'contacts',
    'country', u.country,
    'updatedAt', to_char(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  )
  FROM public."User" u WHERE u.id = person;
$$;
