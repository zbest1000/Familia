// More than one code for the same thing. Systems send their own code beside the public one, so
// that alone is no reason to ask. What it says can be.

import type { Smoking } from "@familia/domain";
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

const DOUBT =
  /\?|\b(unknown|unsure|uncertain|not (known|sure|asked)|possibl[ey]|refused|declined)\b/;
const NEVER = /\bnever\b/;
const NOT_NOW = /\bnon[- ]?smok|\b(no|not|none|denies|without)\b|n['’]t\b/;
const FORMER = /\b(ex|former|formerly|quit|stopped|previous|previously|past|gave up)\b/;
const CURRENT =
  /\b(smokes|smoker|current|currently|daily|every day|some days?|light|heavy|occasional|user)\b/;
const AMOUNT = /\d\s*(\/|\+|per\b|a\b|packs?\b|cig|ppd\b)/;

/**
 * Whether the words name another smoking status, or doubt it. Words that name none, such as
 * "SMK-0" or those of another language, don't contradict it: nobody could tell.
 */
export function contradictsSmoking(words: string | undefined, status: Smoking["status"]): boolean {
  const text = (words ?? "").toLowerCase();
  if (DOUBT.test(text)) return true;
  // The first that fits: "never smoker" and "former heavy smoker" have words of the later ones.
  if (NEVER.test(text)) return status !== "never";
  if (NOT_NOW.test(text)) return status === "current";
  if (FORMER.test(text)) return status !== "former";
  return (CURRENT.test(text) || AMOUNT.test(text)) && status !== "current";
}
