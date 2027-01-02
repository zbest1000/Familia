// The answers of a check-in in words.

import { type CopyKey, t } from "@familia/copy";
import { CHECK_IN_QUESTIONS, type CheckIn, type CheckInQuestion } from "@familia/domain";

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
export const symptomInWords = (saved: string): string => {
  const known = SYMPTOMS.get(saved);
  return known ? t("en", known) : saved;
};

export const questionInWords = (question: CheckInQuestion): string =>
  t("en", `journal.${question}`);

/** Such as "Pain 7 of 10", for each question that was answered. */
export const scoresInWords = (saved: Pick<CheckIn, CheckInQuestion>): string[] =>
  CHECK_IN_QUESTIONS.flatMap((question) => {
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    const value = saved[question];
    if (value === null) return [];
    return [t("en", "journal.answer", { question: questionInWords(question), value })];
  });
