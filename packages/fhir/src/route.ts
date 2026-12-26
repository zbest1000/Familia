// Whether two descriptions of how a medicine is taken say the same.

import { disagree } from "./doubt.js";
import { SNOMED, conceptText, inPlainWords } from "./elements.js";

import type { CodeableConcept } from "fhir/r4";

/** Common words and SNOMED CT codes for each route. */
const ROUTES = [
  ["26643006", "oral", "orally", "mouth", "po"],
  ["37161004", "rectal", "rectally", "rectum", "pr"],
  ["47625008", "intravenous", "intravenously", "iv"],
  ["78421000", "intramuscular", "intramuscularly", "im"],
  ["34206005", "subcutaneous", "subcutaneously", "sc", "subcut"],
  ["6064005", "topical", "topically", "skin", "cutaneous"],
  ["37839007", "sublingual", "sublingually", "tongue"],
  ["46713006", "nasal", "nasally", "nose"],
  ["447694001", "inhaled", "inhalation", "inhale", "respiratory"],
  ["54485002", "ophthalmic", "eye", "eyes"],
  ["10547007", "otic", "ear", "ears"],
  ["16857009", "vaginal", "vaginally", "vagina"],
];

function textsOf(concept: CodeableConcept | undefined): string[] {
  const texts = [concept?.text, ...(concept?.coding ?? []).map((c) => c.display)];
  return texts.filter((text) => text !== undefined);
}

/** Which of the routes above the codes and words name. */
function routesIn(concept: CodeableConcept | undefined): number[] {
  const codes = (concept?.coding ?? []).filter((c) => c.system === SNOMED).map((c) => c.code);
  const words = new Set([...codes, ...textsOf(concept).flatMap((t) => inPlainWords(t).split(" "))]);
  return ROUTES.flatMap((names, i) => (names.some((name) => words.has(name)) ? [i] : []));
}

/** Whether its codes and words name two routes or deny one. A text alone is kept as it is. */
export function isRouteUnclear(route: CodeableConcept | undefined): boolean {
  const codings = route?.coding ?? [];
  if (!route || codings.length === 0) return false;
  const hasTwoCodes = codings.some((a) =>
    codings.some((b) => a.system === b.system && a.code !== b.code),
  );
  const name = conceptText(route) ?? "";
  const isDenied = textsOf(route).some((text) => disagree(text, "") || disagree(text, name));
  return hasTwoCodes || isDenied || routesIn(route).length > 1;
}

/** A prescription that gives no route says nothing against ours. */
export function isSameRoute(
  ours: CodeableConcept | undefined,
  theirs: CodeableConcept | undefined,
): boolean {
  if (!theirs) return true;
  if (isRouteUnclear(theirs)) return false;
  const [a, b] = [routesIn(ours), routesIn(theirs)];
  if (a.length > 0 && b.length > 0) return a.join() === b.join();
  const words = (concept: CodeableConcept | undefined) => inPlainWords(conceptText(concept) ?? "");
  const isSameCode = ours?.coding?.some((c) =>
    theirs.coding?.some((d) => c.code && c.system === d.system && c.code === d.code),
  );
  // With the same code, words that we do not know must still be the same.
  if (isSameCode && (!words(ours) || !words(theirs))) return true;
  return words(ours) === words(theirs) && !hasOtherCode(ours, theirs);
}

function hasOtherCode(ours: CodeableConcept | undefined, theirs: CodeableConcept): boolean {
  return (ours?.coding ?? []).some((c) =>
    theirs.coding?.some((d) => c.code && c.system === d.system && c.code !== d.code),
  );
}
