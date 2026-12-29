import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Button, ManyChoices, OneChoice, Text, TextField } from "../../ui";
import { MIN_TARGET } from "../../ui/looks";

import { nameOf, scoreInWords, SYMPTOMS, symptomInWords, type Answers } from "./answers";

import type { CheckInQuestion } from "@familia/domain";

const FROM_1 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const FROM_0 = [0, ...FROM_1];

/** A question with a button for each number. Both ends say what they mean. */
function Scale({
  question,
  value,
  onChange,
  disabled,
}: {
  question: CheckInQuestion;
  value: number | undefined;
  onChange: (answer: number | undefined) => void;
  disabled: boolean;
}) {
  const scores = question === "pain" ? FROM_0 : FROM_1;
  const labelOf = (score: number) => {
    if (score === scores[0]) return `${score} ${t("en", `journal.${question}.low`)}`;
    return score === 10 ? `10 ${t("en", `journal.${question}.high`)}` : String(score);
  };
  return (
    <View>
      <OneChoice
        label={nameOf(question)}
        hint={question === "pain" ? t("en", "checkin.pain.scale") : undefined}
        choices={scores.map((score) => ({ value: score, label: labelOf(score) }))}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {/* As high with the button as without it, so that nothing moves when they answer. */}
      <View style={styles.answer}>
        <Text variant="bodySmall" emphasis="secondary">
          {scoreInWords(question, value)}
        </Text>
        {value === undefined ? null : (
          <Button
            look="quiet"
            label={t("en", "journal.clear")}
            accessibilityLabel={t("en", "journal.clear.about", { question: nameOf(question) })}
            disabled={disabled}
            onPress={() => onChange(undefined)}
          />
        )}
      </View>
    </View>
  );
}

/** Everything that a check-in asks, for a new one and for one that is corrected. */
export function CheckInFields({
  answers,
  saved,
  onChange,
  problem,
  disabled,
}: {
  answers: Answers;
  /** What the check-in says that they correct. */
  saved?: Answers | undefined;
  onChange: (some: Partial<Answers>) => void;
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
          question={question}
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

const styles = StyleSheet.create({
  answer: {
    minHeight: MIN_TARGET,
    flexDirection: "row",
    // The button goes below the answer if both do not fit, as with large text.
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.s3,
  },
});
