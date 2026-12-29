// What was answered in a check-in: as a form has it, as the API has it, and in words.

import { type CopyKey, t } from "@familia/copy";
import { CHECK_IN_QUESTIONS, type CheckIn, type CheckInQuestion } from "@familia/domain";

import type { Route } from "next";

export const LIST: Route = "/records/check-ins";
export const onePage = (id: string) => `${LIST}/${id}` as Route;
export const editPage = (id: string) => `${LIST}/${id}/edit` as Route;
/** Under which the changes of one are kept until they are saved. */
export const draftKey = (id: string) => `check-in:${id}`;

/** An answer is undefined until the person gives it. 0 is an answer. */
export type Answers = Record<CheckInQuestion, number | undefined> & {
  symptoms: string[];
  freeText: string;
};

export const EMPTY: Answers = {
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

export const saysTheSame = (one: Answers, other: Answers) =>
  JSON.stringify(toSend(one)) === JSON.stringify(toSend(other));

/** The ones to tap, as they are saved. The phone app offers the same ones. */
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
export const symptomInWords = (saved: string): string => {
  const known = SYMPTOMS.get(saved);
  return known ? t("en", known) : saved;
};

export const nameOf = (question: CheckInQuestion): string => t("en", `journal.${question}`);

/** Such as "Pain 7 of 10", for each question that was answered. */
export const scoresInWords = (saved: Pick<CheckIn, CheckInQuestion>): string[] =>
  CHECK_IN_QUESTIONS.flatMap((question) => {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const value = saved[question];
    if (value === null) return [];
    return [t("en", "journal.answer", { question: nameOf(question), value })];
  });

const two = (number: number) => String(number).padStart(2, "0");

/** The calendar day of a moment where the browser is, as "2026-12-28". */
export function dayOf(moment: string | Date): string {
  const at = new Date(moment);
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** When a calendar day begins here. */
export const beginOf = (day: string): Date => new Date(`${day}T00:00:00`);
