// Whether the codes and words for how a medicine is taken say the same.
// Quiet needs a positive match: words that we do not know, ask.

import { disagree } from "./doubt.js";
import { SNOMED, conceptText, inPlainWords } from "./elements.js";

import type { CodeableConcept } from "fhir/r4";

/** The SNOMED CT code and the common words for each route. */
const ROUTES = [
  ["26643006", "oral", "orally", "mouth", "po"],
  ["37161004", "rectal", "rectally", "rectum", "pr"],
  ["6064005", "topical", "topically", "skin", "cutaneous"],
  ["45890007", "transdermal", "transdermally"],
  ["37839007", "sublingual", "sublingually", "tongue"],
  ["54471007", "buccal", "buccally", "cheek"],
  ["46713006", "nasal", "nasally", "nose"],
  ["447694001", "inhaled", "inhalation", "inhale", "respiratory"],
  ["54485002", "ophthalmic", "eye", "eyes"],
  ["10547007", "otic", "ear", "ears"],
  ["16857009", "vaginal", "vaginally", "vagina"],
  ["47625008", "intravenous", "intravenously", "iv"],
  ["78421000", "intramuscular", "intramuscularly", "im"],
  ["34206005", "subcutaneous", "subcutaneously", "sc", "subq", "subcut"],
  ["372464004", "intradermal", "intradermally"],
];
/** The last four are injections. */
const INJECTED = ROUTES.slice(-4).map(([code]) => code);

const wordsOf = (text: string | null | undefined) =>
  inPlainWords((text ?? "").replaceAll(".", ""))
    .replace(/\bsub q\b/g, "subq")
    .replace(/\bunder the skin\b/g, "subcutaneous");

/** The codes of the routes that the words name. An injection without a route counts as one. */
function routesIn(text: string | null | undefined): string[] {
  const words = wordsOf(text).split(" ");
  const named = ROUTES.filter((names) => names.some((name) => words.includes(name)));
  const routes = named.map(([code = ""]) => code);
  const isInjection = ["injection", "injections", "inject", "injected"].some((word) =>
    words.includes(word),
  );
  return isInjection && !routes.some((r) => INJECTED.includes(r))
    ? [...routes, "injection"]
    : routes;
}

/** The route of a code we know, or else of the words. Empty if we know neither. */
function routesOf(concept: CodeableConcept | undefined): string[] {
  const codes = (concept?.coding ?? []).filter((c) => c.system === SNOMED).map((c) => c.code);
  const known = ROUTES.map(([code = ""]) => code).filter((code) => codes.includes(code));
  return known.length > 0 ? known : routesIn(conceptText(concept));
}

/** Whether we cannot read its codes and words as one route. A text alone is kept as it is. */
export function isRouteUnclear(route: CodeableConcept | undefined): boolean {
  const codings = route?.coding ?? [];
  if (!route || codings.length === 0) return false;
  const hasTwoCodes = codings.some((a) =>
    codings.some((b) => a.system === b.system && a.code !== b.code),
  );
  const [own, ...others] = routesOf(route);
  const name = wordsOf(conceptText(route));
  const isAgreeing = (text: string) =>
    !disagree(text, "") && (own ? routesIn(text).join() === own : wordsOf(text) === name);
  const texts = [route.text, ...codings.map((c) => c.display)].filter((t) => t !== undefined);
  return hasTwoCodes || others.length > 0 || !texts.every(isAgreeing);
}

/** A prescription that gives no route says nothing against ours. */
export function isSameRoute(
  ours: CodeableConcept | undefined,
  theirs: CodeableConcept | undefined,
): boolean {
  if (!theirs) return true;
  if (isRouteUnclear(theirs)) return false;
  const [a, b] = [conceptText(ours) ?? "", conceptText(theirs) ?? ""];
  const [one, other] = [routesOf(ours), routesOf(theirs)];
  if (one.length > 0 || other.length > 0) return one.join() === other.join() && !disagree(a, b);
  const pairs = (ours?.coding ?? []).flatMap((c) =>
    (theirs.coding ?? []).filter((d) => c.code && c.system === d.system).map((d) => [c, d]),
  );
  const isSameCode = pairs.some(([c, d]) => c?.code === d?.code);
  const hasOtherCode = pairs.some(([c, d]) => c?.code !== d?.code);
  return !hasOtherCode && (wordsOf(a) === wordsOf(b) || (isSameCode && (!a || !b)));
}
