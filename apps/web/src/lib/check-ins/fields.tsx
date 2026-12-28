"use client";

import { t } from "@familia/copy";
import { Text } from "@familia/ui-web";
import { useRef } from "react";

import { type Answers, nameOf, SYMPTOMS, symptomInWords } from "@/lib/check-ins/answers";
import { Field, type FieldProblem } from "@/lib/field";
import { TapChoice, tapLook } from "@/lib/tap-choice";

import type { CheckInQuestion } from "@familia/domain";

const FROM_1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FROM_0 = [0, ...FROM_1];

/** A question with a button for each number. Both ends say what they mean. */
function Scale({
  question,
  value,
  onChange,
}: {
  question: CheckInQuestion;
  value: number | undefined;
  onChange: (answer: number | undefined) => void;
}) {
  const buttons = useRef<HTMLDivElement>(null);
  const scores = question === "pain" ? FROM_0 : FROM_1;

  function onClear() {
    onChange(undefined);
    // The button is gone, and the keyboard goes on from here.
    buttons.current?.querySelector("input")?.focus();
  }

  return (
    <div>
      {/* As high with the button as without it, so that nothing moves when they answer. */}
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <span id={`${question}-label`} className="text-lg font-medium">
          {nameOf(question)}
        </span>
        {value === undefined ? null : (
          <button
            type="button"
            onClick={onClear}
            aria-label={t("en", "journal.clear.about", { question: nameOf(question) })}
            className="min-h-11 min-w-11 text-base underline"
          >
            {t("en", "journal.clear")}
          </button>
        )}
      </div>
      <div
        id={question}
        ref={buttons}
        role="radiogroup"
        aria-labelledby={`${question}-label`}
        aria-describedby={question === "pain" ? "pain-hint" : undefined}
        className="flex flex-wrap gap-2"
      >
        {scores.map((score) => (
          <TapChoice
            key={score}
            name={question}
            isChosen={value === score}
            onChoose={() => onChange(score)}
          >
            {score === scores[0]
              ? `${score} ${t("en", `journal.${question}.low`)}`
              : score === 10
                ? `10 ${t("en", `journal.${question}.high`)}`
                : score}
          </TapChoice>
        ))}
      </div>
      {question === "pain" ? (
        <Text id="pain-hint" emphasis="secondary" className="mt-2 text-sm">
          {t("en", "checkin.pain.scale")}
        </Text>
      ) : null}
    </div>
  );
}

/** Everything that a check-in asks, for a new one and for one that is corrected. */
export function CheckInFields({
  answers,
  saved,
  onChange,
  problem,
}: {
  answers: Answers;
  /** What the check-in says that they correct. */
  saved?: Answers;
  onChange: (some: Partial<Answers>) => void;
  problem: FieldProblem | null;
}) {
  const { symptoms } = answers;
  // Nobody is asked this here any more. But if it was answered, they can correct it.
  const wasAsked = saved?.physical !== undefined || answers.physical !== undefined;
  const questions: CheckInQuestion[] = ["pain", "mental", "energy"];
  // Also those that came from elsewhere, or they could not take them away.
  const offered = new Set([...SYMPTOMS.keys(), ...(saved?.symptoms ?? []), ...symptoms]);
  return (
    <>
      {(wasAsked ? [...questions, "physical" as const] : questions).map((question) => (
        <Scale
          key={question}
          question={question}
          // eslint-disable-next-line security/detect-object-injection -- one of four names
          value={answers[question]}
          onChange={(answer) => onChange({ [question]: answer })}
        />
      ))}

      <div role="group" aria-labelledby="symptoms-label" aria-describedby="symptoms-hint">
        <p id="symptoms-label" className="text-lg font-medium">
          {t("en", "journal.symptoms")}
        </p>
        <Text id="symptoms-hint" emphasis="secondary" className="text-sm">
          {t("en", "journal.symptoms.hint")}
        </Text>
        <div className="mt-2 flex flex-wrap gap-2">
          {[...offered].map((symptom) => {
            const isOn = symptoms.includes(symptom);
            const others = symptoms.filter((other) => other !== symptom);
            return (
              <button
                key={symptom}
                type="button"
                aria-pressed={isOn}
                onClick={() => onChange({ symptoms: isOn ? others : [...symptoms, symptom] })}
                className={`${tapLook(isOn)} [overflow-wrap:anywhere] ${
                  isOn ? "" : "enabled:hover:bg-ink-50"
                }`}
              >
                {symptomInWords(symptom)}
              </button>
            );
          })}
        </div>
      </div>

      <Field
        id="note"
        label={t("en", "checkin.note")}
        rows={3}
        value={answers.freeText}
        onChange={(freeText) => onChange({ freeText })}
        problem={problem}
      />
    </>
  );
}
