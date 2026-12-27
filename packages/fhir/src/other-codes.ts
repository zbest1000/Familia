// More than one code for the same thing. Systems send their own code beside the public one, so
// that alone is no reason to ask. What it says can be.

import type { Coding } from "fhir/r4";

const PUBLIC = [
  ...["http://snomed.info/", "http://loinc.org", "http://hl7.org/", "http://terminology.hl7.org/"],
  ...["http://www.nlm.nih.gov/", "http://www.ama-assn.org/", "http://unitsofmeasure.org"],
  // SNOMED CT, LOINC, ICD-10-CM and ICD-10.
  ...["urn:oid:2.16.840.1.113883.6."],
];

/** Whether only the system that sent it knows what the code means. */
export const isLocal = ({ system }: Coding): boolean =>
  system !== undefined && !PUBLIC.some((start) => system.startsWith(start));

/** Whether it is nothing but a code, so that no element in it can say something else. */
export const isPlainCoding = (coding: Coding): boolean =>
  Object.keys(coding).every((key) =>
    ["system", "version", "code", "display", "userSelected"].includes(key),
  );
