// Whether words beside a code or a name deny it, doubt it or name something
// else. English only: a denial in another language is not noticed.

import { cleanText, conceptText, inPlainWords, isUnknownCoding } from "./elements.js";
import { reportLoss } from "./losses.js";

import type { MappingLoss } from "./losses.js";
import type { CodeableConcept } from "fhir/r4";

// In all lists below, words are spelled as toTokens leaves them.

// Parts of published names that say nothing about whether the patient has it.
const NEUTRAL = [
  "not otherwise specified",
  "not elsewhere classified",
  "not classified elsewhere",
  "not further specified",
  "not specified",
  // "Contact with and (suspected) exposure to ..." in ICD-10-CM.
  "suspected exposure",
  "suspected , exposure",
  // A brand name.
  "no spa",
];

// These limit a name instead of denying it: "Migraine without aura". They
// matter only when the other name says the opposite. Any other "no" or "not"
// is taken as a denial, because missing one is worse than asking too often.
const LIMITS = [
  "without",
  "with no",
  "not intractable",
  "not having",
  "not in remission",
  "not delivered",
  "not due",
  "not caused",
  "not requiring",
  "not resulting",
  "not associated",
  "not involving",
  "not affecting",
];

/** Two names agree only if each kind occurs equally often in both. */
const DOUBTS = [
  ["no", "not", "none", "never", "cannot", "deny", "denies", "denied", "negative for"],
  ["no longer"],
  [
    "rule out",
    "rules out",
    "ruled out",
    "ruling out",
    "excluded",
    "refuted",
    "disproved",
    "disproven",
  ],
  [
    "suspected",
    "suspicion",
    "possible",
    "possibly",
    "probable",
    "probably",
    "presumed",
    "query",
    "questionable",
    "questioned",
    "doubted",
    "doubtful",
    "likely",
    "unlikely",
    "unconfirmed",
  ],
];

const STARTS_SCOPE = new Set(["no", "not", "never", "without", "denies", "denied"]);
const FILLERS = new Set(
  "a an and any as evidence for had has have having history in known mention of or the to with".split(
    " ",
  ),
);

/** Lower-case words, with a comma where the text has a break. */
function toTokens(text: string): string {
  const plain = text
    .toLowerCase()
    .replace(/n['’]t\b/g, " not")
    .replace(/\br\/o\b/g, "rule out")
    .replace(/\bw\/o\b|\babsence of\b|\bfree of\b/g, "without")
    .replace(/\bno\.? (?=\d)/g, "number ")
    .replace(/\bnkd?a\b/g, "no known allergy")
    .replace(/[,;:()[\]–—]| - /g, " , ")
    .replace(/[^\p{L}\p{N},]+/gu, " ");
  return NEUTRAL.reduce((rest, words) => rest.replaceAll(` ${words} `, " "), ` ${plain} `);
}

function countOf(tokens: string, words: readonly string[]): number {
  return words.reduce((sum, word) => sum + tokens.split(` ${word} `).length - 1, 0);
}

/** The words a name denies or leaves out, and the ones it affirms. */
function splitByScope(tokens: string): { denied: string[]; affirmed: string[] } {
  const denied: string[] = [];
  const affirmed: string[] = [];
  let isDenied = false;
  let isNextDenied = false;
  for (const word of tokens.split(" ").filter(Boolean)) {
    if (word === ",") {
      isDenied = false;
    } else if (STARTS_SCOPE.has(word)) {
      isDenied = true;
    } else if (word === "non") {
      isNextDenied = true;
      continue;
    } else if (word.startsWith("non") && word.length > 6) {
      denied.push(word.slice(3));
    } else if (!FILLERS.has(word)) {
      (isDenied || isNextDenied ? denied : affirmed).push(word);
    }
    isNextDenied = false;
  }
  return { denied, affirmed };
}

/** The same word, or another ending of it: "diabetes" and "diabetic". */
function isSameWord(a: string, b: string): boolean {
  if (a === b) return true;
  let shared = 0;
  while (shared < a.length && a.at(shared) === b.at(shared)) shared += 1;
  return shared >= 4 && a.length - shared <= 3 && b.length - shared <= 3;
}

const has = (words: string[], word: string) => words.some((other) => isSameWord(word, other));

function deniesPartOf(
  one: ReturnType<typeof splitByScope>,
  other: ReturnType<typeof splitByScope>,
): boolean {
  return one.denied.some((word) => !has(one.affirmed, word) && has(other.affirmed, word));
}

const isQuestion = (text: string) => ["?", "？", "؟"].some((mark) => text.includes(mark));

/** Whether one of two names denies or doubts what the other one says. */
export function disagree(one: string, other: string): boolean {
  if (isQuestion(one) !== isQuestion(other)) return true;
  const [a, b] = [toTokens(one), toTokens(other)];
  // A limit is taken out before counting, so that its "no" or "not" is not a denial.
  const withoutLimits = (tokens: string) =>
    LIMITS.reduce((rest, words) => rest.replaceAll(` ${words} `, " "), tokens);
  const [x, y] = [withoutLimits(a), withoutLimits(b)];
  if (DOUBTS.some((words) => countOf(x, words) !== countOf(y, words))) return true;
  const [scopeA, scopeB] = [splitByScope(a), splitByScope(b)];
  return deniesPartOf(scopeA, scopeB) || deniesPartOf(scopeB, scopeA);
}

/**
 * Asks for a review of each text in the concept that disagrees with the name
 * the record keeps. An empty name means that the record keeps none.
 */
export function reviewWords(
  losses: MappingLoss[],
  path: string,
  concept: CodeableConcept | undefined,
  name: string | null = conceptText(concept),
): void {
  const texts: Array<[string, string | undefined]> = [
    [`${path}.text`, concept?.text],
    ...(concept?.coding ?? []).map((coding, i): [string, string | undefined] => [
      `${path}.coding[${i}].display`,
      isUnknownCoding(coding) ? undefined : coding.display,
    ]),
  ];
  for (const [textPath, value] of texts) {
    const text = cleanText(value);
    if (text && disagree(text, name ?? "")) reportLoss(losses, textPath, "needs_review");
  }
}

const SEVERITY_WORDS = ["mild", "moderate", "severe", "critical", "fatal", "life threatening"];

/** Whether the words name a severity other than the one the record keeps. */
export function namesOtherSeverity(text: string | undefined, kept: string): boolean {
  const words = ` ${inPlainWords(text)} `;
  return SEVERITY_WORDS.some((word) => word !== kept && words.includes(` ${word} `));
}
