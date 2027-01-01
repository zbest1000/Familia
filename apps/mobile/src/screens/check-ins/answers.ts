// What was answered in a check-in: as a form has it, as the API has it, and in words. The website
// has the same questions, symptoms and words.

import { t, type CopyKey } from "@familia/copy";
import { CHECK_IN_QUESTIONS, type CheckIn, type CheckInQuestion } from "@familia/domain";

import { whyTooLong } from "../../lib/why-failed";

/** An answer is undefined until the person gives it. 0 is an answer. */
export type Answers = Record<CheckInQuestion, number | undefined> & {
  symptoms: string[];
  freeText: string;
};

export const NO_ANSWERS: Answers = {
  physical: undefined,
  mental: undefined,
  energy: undefined,
  pain: undefined,
  symptoms: [],
  freeText: "",
};

export const isNothing = ({ physical, mental, energy, pain, symptoms, freeText }: Answers) =>
  [physical, mental, energy, pain].every((answer) => answer === undefined) &&
  symptoms.length === 0 &&
  !freeText.trim();

export const answersOf = (saved: CheckIn): Answers => ({
  physical: saved.physical ?? undefined,
  mental: saved.mental ?? undefined,
  energy: saved.energy ?? undefined,
  pain: saved.pain ?? undefined,
  symptoms: saved.symptoms,
  freeText: saved.freeText ?? "",
});

/** As a correction is sent: null takes an answer back. */
export const toSend = (answers: Answers) => ({
  physical: answers.physical ?? null,
  mental: answers.mental ?? null,
  energy: answers.energy ?? null,
  pain: answers.pain ?? null,
  // In one order, so that the same ones are the same answers.
  symptoms: [...answers.symptoms].sort(),
  freeText: answers.freeText.trim() || null,
});

export const saysTheSame = (one: Answers, other: Answers): boolean =>
  JSON.stringify(toSend(one)) === JSON.stringify(toSend(other));

export const whyNoteTooLong = ({ freeText }: Answers): string | null =>
  whyTooLong(t("en", "checkin.note"), freeText, "checkInNote");

/** The ones to tap, as they are saved. */
export const SYMPTOMS: ReadonlyMap<string, CopyKey> = new Map([
  ["headache", "journal.symptom.headache"],
  ["nausea", "journal.symptom.nausea"],
  ["fatigue", "journal.symptom.fatigue"],
  ["anxious", "journal.symptom.anxious"],
  ["low mood", "journal.symptom.lowMood"],
  ["joint pain", "journal.symptom.jointPain"],
  ["back pain", "journal.symptom.backPain"],
  ["insomnia", "journal.symptom.insomnia"],
  ["dizziness", "journal.symptom.dizziness"],
  ["shortness of breath", "journal.symptom.shortBreath"],
]);

/** One that came from elsewhere is shown as it was written. */
export function symptomInWords(saved: string): string {
  const known = SYMPTOMS.get(saved);
  return known ? t("en", known) : saved;
}

export const nameOf = (question: CheckInQuestion): string => t("en", `journal.${question}`);

/** Such as "7 of 10", with what the ends of the scale mean. */
export function scoreInWords(question: CheckInQuestion, value: number | null | undefined): string {
  if (value === null || value === undefined) return t("en", "checkin.notAnswered");
  const number = t("en", "journal.score", { value });
  if (value === (question === "pain" ? 0 : 1)) {
    return `${number} (${t("en", `journal.${question}.low`)})`;
  }
  return value === 10 ? `${number} (${t("en", `journal.${question}.high`)})` : number;
}

/** With commas, never dots: a dot would stand alone at the end of a line, and be read aloud. */
const together = (parts: string[]): string => parts.filter(Boolean).join(", ");

const answersIn = (saved: CheckIn, as: "journal.answer" | "phone.day.short"): string =>
  together(
    CHECK_IN_QUESTIONS.map((question) => {
      // eslint-disable-next-line security/detect-object-injection -- one of four names
      const value = saved[question];
      if (value === null) return "";
      // A name and its number stay in one line.
      return t("en", as, { question: nameOf(question), value }).replace(/ /g, "\u00a0");
    }),
  );

const symptomsIn = ({ symptoms }: CheckIn): string[] => symptoms.map(symptomInWords);

const noteIn = ({ freeText }: CheckIn): string =>
  freeText?.trim() ? t("en", "journal.hasNote") : "";

/** All of it, one kind on each line, also what the note says. To choose between two of them. */
export function inFull(saved: CheckIn): string[] {
  const note = saved.freeText?.trim();
  return [
    answersIn(saved, "journal.answer"),
    together(symptomsIn(saved)),
    note ? t("en", "phone.day.savedNote", { note }) : "",
  ].filter(Boolean);
}

/** All of that in one sentence, as long as it needs. Of a note only that there is one. */
export const inOneSentence = (saved: CheckIn): string =>
  together([answersIn(saved, "journal.answer"), ...symptomsIn(saved), noteIn(saved)]);

/**
 * For one of many rows: the numbers, and below them the rest. Give `Row` both as they are, so that
 * nothing is cut where the text is larger. How far each number can go is on the page of the
 * check-in, and in what a screen reader says.
 */
export const inRow = (saved: CheckIn): string[] =>
  [answersIn(saved, "phone.day.short"), together([...symptomsIn(saved), noteIn(saved)])].filter(
    Boolean,
  );
