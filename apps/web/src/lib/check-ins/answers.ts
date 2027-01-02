// What was answered in a check-in: as a form has it, as the API has it, and in words.

import type { CheckIn, CheckInQuestion } from "@familia/domain";
import type { Route } from "next";

export {
  questionInWords as nameOf,
  scoresInWords,
  symptomInWords,
  SYMPTOMS,
} from "@familia/records";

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

const two = (number: number) => String(number).padStart(2, "0");

/** The calendar day of a moment where the browser is, as "2026-12-28". */
export function dayOf(moment: string | Date): string {
  const at = new Date(moment);
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
}

/** When a calendar day begins here. */
export const beginOf = (day: string): Date => new Date(`${day}T00:00:00`);
