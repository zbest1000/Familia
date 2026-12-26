# FHIR R4 JSON schema

`fhir.schema.json` is the JSON schema of HL7 FHIR R4 (4.0.1), unmodified. The
tests use it to check that what we export is valid FHIR. It is not shipped.

- Source: <https://hl7.org/fhir/R4/fhir.schema.json.zip>, downloaded 2026-12-26
- SHA-256 of the file: `2230406893b4cf002a4ee1e5e2bbeca22ac5d2d4931b3e9ef7b9594bbc376a01`
- Licence: Creative Commons "No Rights Reserved" (CC0), see
  <https://hl7.org/fhir/R4/license.html>

The schema checks structure only. It does not check the rules between fields or
the lists of codes, so `mapping.test.ts` covers the ones we rely on.
