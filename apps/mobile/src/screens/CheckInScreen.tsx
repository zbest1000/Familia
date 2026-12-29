import { t } from "@familia/copy";
import { color, radius, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { useForm } from "../lib/use-form";
import { whyFailed, whyTooLong } from "../lib/why-failed";
import { Button } from "../ui/Button";
import { Heading } from "../ui/Heading";
import { Screen } from "../ui/Screen";
import { Problem } from "../ui/states";
import { TextField } from "../ui/TextField";

const SYMPTOMS = [
  "headache",
  "nausea",
  "fatigue",
  "anxious",
  "low mood",
  "joint pain",
  "back pain",
  "insomnia",
];

/** Undefined until the person answers. */
type Answer = number | undefined;

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** What the ends of the pain scale mean. The other scales have no such words. */
const PAIN_ENDS: Record<number, string> = {
  0: t("en", "checkin.pain.none"),
  10: t("en", "checkin.pain.worst"),
};

function Question({
  label,
  hint,
  scores = SCORES,
  ends = {},
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  scores?: number[];
  ends?: Record<number, string>;
  value: Answer;
  onChange: (answer: Answer) => void;
}) {
  return (
    <View style={{ marginTop: space.s4 }}>
      <View style={styles.question}>
        <Text variant="bodySmall">{label}</Text>
        <Text variant="bodySmall" emphasis="secondary">
          {value === undefined ? t("en", "checkin.notAnswered") : (ends[value] ?? `${value}/10`)}
        </Text>
      </View>
      {hint ? (
        <Text variant="bodySmall" emphasis="secondary">
          {hint}
        </Text>
      ) : null}
      <View style={styles.scores}>
        {scores.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${ends[n] ?? `${n} of 10`}`}
            accessibilityState={{ selected: n === value }}
            // The same answer again takes it back.
            onPress={() => onChange(n === value ? undefined : n)}
            style={[styles.score, n === value ? styles.chipOn : styles.chipOff]}
          >
            <Text variant="bodySmall" style={n === value ? { color: "white" } : undefined}>
              {String(n)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function CheckInScreen() {
  // A new form for each check-in, so that it starts without the last one's answers.
  const [done, setDone] = useState(false);
  if (!done) return <CheckInForm onSaved={() => setDone(true)} />;
  return (
    <Screen>
      <Heading>{t("en", "checkin.savedTitle")}</Heading>
      <Card style={{ gap: space.s4 }}>
        <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
        <Button label="New check-in" onPress={() => setDone(false)} />
      </Card>
    </Screen>
  );
}

type Answers = {
  physical?: Answer;
  mental?: Answer;
  energy?: Answer;
  pain?: Answer;
  symptoms: string[];
  freeText: string;
};
const NO_ANSWERS: Answers = { symptoms: [], freeText: "" };

const isNothing = ({ physical, mental, energy, pain, symptoms, freeText }: Answers) =>
  [physical, mental, energy, pain].every((answer) => answer === undefined) &&
  symptoms.length === 0 &&
  !freeText.trim();

function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const form = useForm({
    name: "check-in:new",
    start: NO_ANSWERS,
    check: (answers) => {
      if (isNothing(answers)) return { field: null, message: t("en", "checkin.nothing") };
      const tooLong = whyTooLong(t("en", "checkin.note"), answers.freeText, "checkInNote");
      return tooLong ? { field: "freeText", message: tooLong } : null;
    },
    save: ({ freeText, ...answers }, tried) =>
      api.submitCheckIn({ ...answers, freeText: freeText.trim() || undefined, ...tried }),
    // Other answers with the same ID take the place of the saved ones. Later they are new ones.
    correctsFor: 60 * 60 * 1000,
    explain: (err) => whyFailed(err, t("en", "checkin.failed")),
    onSaved,
  });
  const { physical, mental, energy, pain, symptoms, freeText } = form.values;

  return (
    <Screen intro={t("en", "checkin.intro")}>
      <Card>
        <Question
          label="Physical"
          value={physical}
          onChange={(answer) => form.set({ physical: answer })}
        />
        <Question
          label="Mental"
          value={mental}
          onChange={(answer) => form.set({ mental: answer })}
        />
        <Question
          label="Energy"
          value={energy}
          onChange={(answer) => form.set({ energy: answer })}
        />
        <Question
          label="Pain"
          hint={t("en", "checkin.pain.scale")}
          scores={[0, ...SCORES]}
          ends={PAIN_ENDS}
          value={pain}
          onChange={(answer) => form.set({ pain: answer })}
        />

        <View style={{ marginTop: space.s5 }}>
          <Text variant="bodySmall">Anything in particular?</Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s2, marginTop: space.s2 }}
          >
            {SYMPTOMS.map((s) => {
              const isOn = symptoms.includes(s);
              const others = symptoms.filter((other) => other !== s);
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityLabel={s}
                  accessibilityState={{ selected: isOn }}
                  onPress={() => form.set({ symptoms: isOn ? others : [...symptoms, s] })}
                  style={[styles.chip, isOn ? styles.chipOn : styles.chipOff]}
                >
                  <Text variant="bodySmall" style={isOn ? { color: "white" } : undefined}>
                    {s}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      <TextField
        label={t("en", "checkin.note")}
        value={freeText}
        onChange={(text) => form.set({ freeText: text })}
        problem={form.problemOf("freeText")}
        lines={3}
        disabled={form.busy}
      />
      <Problem text={form.problem} />
      <Button label="Save check-in" busy={form.busy} onPress={() => void form.submit()} />
    </Screen>
  );
}

/** The least size that is easy to press. */
const MIN_TARGET = 44;

const styles = StyleSheet.create({
  // The answer goes under the question if both do not fit, as with large text.
  question: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: space.s2,
  },
  scores: { flexDirection: "row", flexWrap: "wrap", marginTop: space.s2, gap: space.s1 },
  score: {
    width: MIN_TARGET,
    height: MIN_TARGET,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  chip: {
    minHeight: MIN_TARGET,
    justifyContent: "center",
    paddingHorizontal: space.s3,
    paddingVertical: space.s1 + 2,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  chipOn: { backgroundColor: color.light.textPrimary, borderColor: color.light.textPrimary },
  chipOff: { backgroundColor: color.light.surface0, borderColor: color.light.borderStrong },
});
