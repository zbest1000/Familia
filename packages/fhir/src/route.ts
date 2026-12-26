// Whether the codes and words for how a medicine is taken say the same.
// Quiet needs a positive match: every word must name the route or be on a short
// list of harmless ones.

import { disagree } from "./doubt.js";
import { SNOMED, conceptText, toPlainWords } from "./elements.js";

import type { CodeableConcept } from "fhir/r4";

const ORAL = "26643006";

/** The SNOMED CT code and the common names of each route. */
const ROUTES: Array<[code: string, ...names: string[]]> = [
  [ORAL, "oral", "orally", "mouth", "po", "per os"],
  ["37161004", "rectal", "rectally", "rectum", "per rectum", "pr"],
  ["6064005", "topical", "topically", "skin", "cutaneous"],
  ["45890007", "transdermal", "transdermally"],
  ["37839007", "sublingual", "sublingually", "under the tongue", "sl"],
  ["54471007", "buccal", "buccally", "cheek"],
  ["46713006", "nasal", "nasally", "nose"],
  ["447694001", "inhaled", "inhalation", "inhale", "respiratory", "respiratory tract"],
  // Not "eyes" or "ears": a dose in each is two.
  ["54485002", "ophthalmic", "eye"],
  ["10547007", "otic", "ear"],
  ["16857009", "vaginal", "vaginally", "vagina", "per vagina"],
  ["47625008", "intravenous", "intravenously", "iv"],
  ["78421000", "intramuscular", "intramuscularly", "im"],
  ["34206005", "subcutaneous", "subcutaneously", "under the skin", "sc", "subq", "sub q", "subcut"],
  ["372464004", "intradermal", "intradermally", "into the skin"],
];
/** The last four are injections. */
const INJECTED = ROUTES.slice(-4).map(([code]) => code);
const INJECTION = ["injection", "injections", "inject", "injected"];

const HARMLESS = ["route", "via", "by", "use", "into", "the"];

/** Longest first, so that "under the skin" is not read as "skin". */
const NAMES = ROUTES.flatMap(([route, ...names]) =>
  names.map((name) => ({ route, words: name.split(" ") })),
).sort((a, b) => b.words.length - a.words.length);

const nameAt = (words: string[], at: number) =>
  NAMES.find((name) => name.words.every((word, i) => words.at(at + i) === word));

/** The code of the one route that the words start with, and how many words name it. */
export function readRoute(words: string[]): { route: string; length: number } | undefined {
  let route: string | undefined;
  let hasInjection = false;
  let length = 0;
  while (length < words.length) {
    const name = nameAt(words, length);
    if (name && route !== undefined && name.route !== route) break;
    const word = words.at(length) ?? "";
    const isInjection = INJECTION.includes(word);
    if (!name && !isInjection && !HARMLESS.includes(word)) break;
    hasInjection ||= isInjection;
    route ??= name?.route;
    length += name?.words.length ?? 1;
  }
  if (!route || (hasInjection && !INJECTED.includes(route))) return undefined;
  return { route, length };
}

/** The route that the whole text names. */
function routeNamed(text: string | null | undefined): string | undefined {
  const words = toPlainWords(text);
  const read = readRoute(words);
  return read?.length === words.length ? read.route : undefined;
}

/** The route of a code we know, or else of the words. */
function routeOf(concept: CodeableConcept | undefined): string | undefined {
  const codes = (concept?.coding ?? []).filter((c) => c.system === SNOMED).map((c) => c.code);
  return ROUTES.find(([code]) => codes.includes(code))?.[0] ?? routeNamed(conceptText(concept));
}

/** Whether a dose text may name this route. Without a coded one, only "by mouth" is expected. */
export function allowsRoute(coded: CodeableConcept | undefined, named: string): boolean {
  return named === (coded ? routeOf(coded) : ORAL);
}

export function allowsInjection(coded: CodeableConcept | undefined): boolean {
  return !coded || INJECTED.includes(routeOf(coded) ?? "");
}

const plain = (text: string | null | undefined) => toPlainWords(text).join(" ");

/** Whether we cannot read its codes and words as one route. A text alone is kept as it is. */
export function isRouteUnclear(route: CodeableConcept | undefined): boolean {
  const codings = route?.coding ?? [];
  if (!route || codings.length === 0) return false;
  const hasTwoCodes = codings.some((a) =>
    codings.some((b) => a.system === b.system && a.code !== b.code),
  );
  const own = routeOf(route);
  const name = plain(conceptText(route));
  // Words for a route that is not in our list must be the same everywhere.
  const isSameUnknown = (text: string) =>
    plain(text) === name &&
    !disagree(text, "") &&
    !toPlainWords(text).some((_, i, words) => nameAt(words, i));
  const texts = [route.text, ...codings.map((c) => c.display)].filter((t) => t !== undefined);
  return hasTwoCodes || !texts.every((t) => (own ? routeNamed(t) === own : isSameUnknown(t)));
}

/** A prescription that gives no route says nothing against ours. */
export function isSameRoute(
  ours: CodeableConcept | undefined,
  theirs: CodeableConcept | undefined,
): boolean {
  if (!theirs) return true;
  if (isRouteUnclear(theirs)) return false;
  const [one, other] = [routeOf(ours), routeOf(theirs)];
  if (one ?? other) return one === other;
  const [a, b] = [conceptText(ours) ?? "", conceptText(theirs) ?? ""];
  const pairs = (ours?.coding ?? []).flatMap((c) =>
    (theirs.coding ?? []).filter((d) => c.code && c.system === d.system).map((d) => [c, d]),
  );
  const isSameCode = pairs.some(([c, d]) => c?.code === d?.code);
  const hasOtherCode = pairs.some(([c, d]) => c?.code !== d?.code);
  const isSameText = plain(a) === plain(b) && !disagree(a, b);
  return !hasOtherCode && (isSameText || (isSameCode && (!a || !b)));
}
