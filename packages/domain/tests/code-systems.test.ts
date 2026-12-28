import { describe, expect, it } from "vitest";

import { codeSystemName } from "../src/index.js";

describe("codeSystemName", () => {
  it.each([
    ["http://snomed.info/sct", "SNOMED CT"],
    ["http://snomed.info/sct/731000124108/version/20250901", "SNOMED CT"],
    ["urn:oid:2.16.840.1.113883.6.96", "SNOMED CT"],
    ["2.16.840.1.113883.6.96", "SNOMED CT"],
    ["http://hl7.org/fhir/sid/icd-10", "ICD-10"],
    ["http://hl7.org/fhir/sid/icd-10-cm", "ICD-10-CM"],
    ["urn:oid:2.16.840.1.113883.6.90", "ICD-10-CM"],
    ["urn:oid:2.16.840.1.113883.6.4", "ICD-10-PCS"],
    ["http://hl7.org/fhir/sid/icd-9-cm", "ICD-9-CM"],
    ["http://id.who.int/icd/release/11/2024-01/mms", "ICD-11"],
    ["HTTPS://www.nlm.nih.gov/research/umls/rxnorm/", "RxNorm"],
    ["http://loinc.org|2.78", "LOINC"],
    ["http://hl7.org/fhir/sid/cvx", "CVX"],
    ["http://hl7.org/fhir/sid/ndc", "NDC"],
    ["http://www.whocc.no/atc", "ATC"],
    ["http://www.ama-assn.org/go/cpt", "CPT"],
    // Not an address, but what the source calls it.
    [" Clinic list ", "Clinic list"],
    ["Clinic list, ed. 2.1", "Clinic list, ed. 2.1"],
  ])("knows %s", (system, name) => {
    expect(codeSystemName(system)).toBe(name);
  });

  it.each([
    "https://codes.example/unknown",
    // They only look like one of the above.
    "https://codes.example/snomed.info/sct",
    "http://snomed.info/sct-local",
    "http://snomed.info/xsct",
    "http://hl7.org/fhir/sid/icd-10-notes",
    "https://codes.example/not-rxnorm",
    "https://myloinc.org",
    "urn:oid:9.2.16.840.1.113883.6.96",
    "1.2.3.4",
    "codes.example",
    "Clinic list codes.example",
    "Clinic list (Codes.Example)",
    "ICD-10 by someone@codes.example",
    "Clinic list codes.\u200bexample",
    "Clinic list 1.2.3.4",
    "Liste kliniken.例え",
    "",
    null,
    undefined,
  ])("has no name for %s", (system) => {
    expect(codeSystemName(system)).toBeNull();
  });
});
