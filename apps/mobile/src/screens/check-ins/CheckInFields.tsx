import { t } from "@familia/copy";

import { ManyChoices, Scale, TextField } from "../../ui";

import { nameOf, SYMPTOMS, symptomInWords, type Answers } from "./answers";

import type { CheckInQuestion } from "@familia/domain";

/** Everything that a check-in asks, for a new one and for one that is corrected. */
export function CheckInFields({
  answers,
  saved,
  onChange,
  noteName,
  problem,
  disabled,
}: {
  answers: Answers;
  /** What the check-in says that they correct. */
  saved?: Answers | undefined;
  onChange: (some: Partial<Answers>) => void;
  /** What the form calls the note, so that the page can go to it if it is wrong. */
  noteName: string;
  /** What is wrong with the note. */
  problem: string | null;
  disabled: boolean;
}) {
  const { symptoms } = answers;
  // Nobody is asked this any more. But if it was answered, they can correct it.
  const wasAsked = saved?.physical !== undefined || answers.physical !== undefined;
  const questions: CheckInQuestion[] = ["pain", "mental", "energy"];
  if (wasAsked) questions.push("physical");
  // Also those that came from elsewhere, or they could not take them away.
  const offered = new Set([...SYMPTOMS.keys(), ...(saved?.symptoms ?? []), ...symptoms]);
  return (
    <>
      {questions.map((question) => (
        <Scale
          key={question}
          label={question === "physical" ? t("en", "phone.day.askBody") : nameOf(question)}
          from={question === "pain" ? 0 : 1}
          low={t("en", `journal.${question}.low`)}
          high={t("en", `journal.${question}.high`)}
          // eslint-disable-next-line security/detect-object-injection -- one of four names
          value={answers[question]}
          onChange={(answer) => onChange({ [question]: answer })}
          disabled={disabled}
        />
      ))}
      <ManyChoices
        label={t("en", "journal.symptoms")}
        hint={t("en", "journal.symptoms.hint")}
        choices={[...offered].map((value) => ({ value, label: symptomInWords(value) }))}
        values={symptoms}
        // In one order, so that the same ones are the same answers.
        onChange={(chosen) => onChange({ symptoms: [...chosen].sort() })}
        disabled={disabled}
      />
      <TextField
        name={noteName}
        label={t("en", "checkin.note")}
        value={answers.freeText}
        onChange={(freeText) => onChange({ freeText })}
        problem={problem}
        lines={3}
        disabled={disabled}
      />
    </>
  );
}
