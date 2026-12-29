import { t, type CopyKey } from "@familia/copy";
import { color, radius, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { api } from "../lib/api";
import { useForm } from "../lib/use-form";
import { whyNotSurelySaved, whyTooLong } from "../lib/why-failed";
import { Button } from "../ui/Button";
import { Heading } from "../ui/Heading";
import { SaveButton } from "../ui/SaveButton";
import { Screen } from "../ui/Screen";
import { TextField } from "../ui/TextField";

/** The ones to tap, as they are saved. The website offers the same ones. */
const SYMPTOMS: [string, CopyKey][] = [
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
            accessibilityLabel={`${label}: ${ends[n] ?? t("en", "journal.score", { value: n })}`}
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
        <Button label={t("en", "phone.checkIn.new")} onPress={() => setDone(false)} />
      </Card>
    </Screen>
  );
}

type Answers = {
  physical: Answer;
  mental: Answer;
  energy: Answer;
  pain: Answer;
  symptoms: string[];
  freeText: string;
};
/** With all of them in one order, so that the same ones are the same answers. */
const NO_ANSWERS: Answers = {
  physical: undefined,
  mental: undefined,
  energy: undefined,
  pain: undefined,
  symptoms: [],
  freeText: "",
};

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
    // If they corrected it on the website meanwhile. Null takes an answer back.
    update: (id, { physical, mental, energy, pain, symptoms, freeText }) =>
      api.updateCheckIn(id, {
        physical: physical ?? null,
        mental: mental ?? null,
        energy: energy ?? null,
        pain: pain ?? null,
        symptoms,
        freeText: freeText.trim() || null,
      }),
    // Other answers with the same ID take the place of the saved ones. Later, or on the next day,
    // they are another check-in.
    correctsFor: 60 * 60 * 1000,
    isEmpty: isNothing,
    explain: (err) =>
      whyNotSurelySaved(err, {
        failed: t("en", "checkin.failed"),
        unsure: t("en", "checkin.unsure"),
      }),
    onSaved,
  });
  const { physical, mental, energy, pain, symptoms, freeText } = form.values;

  return (
    <Screen intro={t("en", "checkin.intro")}>
      <Card>
        <Question
          label={t("en", "journal.physical")}
          value={physical}
          onChange={(answer) => form.set({ physical: answer })}
        />
        <Question
          label={t("en", "journal.mental")}
          value={mental}
          onChange={(answer) => form.set({ mental: answer })}
        />
        <Question
          label={t("en", "journal.energy")}
          value={energy}
          onChange={(answer) => form.set({ energy: answer })}
        />
        <Question
          label={t("en", "journal.pain")}
          hint={t("en", "checkin.pain.scale")}
          scores={[0, ...SCORES]}
          ends={PAIN_ENDS}
          value={pain}
          onChange={(answer) => form.set({ pain: answer })}
        />

        <View style={{ marginTop: space.s5 }}>
          <Text variant="bodySmall">{t("en", "journal.symptoms")}</Text>
          <Text variant="bodySmall" emphasis="secondary">
            {t("en", "journal.symptoms.hint")}
          </Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s2, marginTop: space.s2 }}
          >
            {SYMPTOMS.map(([s, name]) => {
              const isOn = symptoms.includes(s);
              const others = symptoms.filter((other) => other !== s);
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityLabel={t("en", name)}
                  accessibilityState={{ selected: isOn }}
                  onPress={() => form.set({ symptoms: isOn ? others : [...symptoms, s].sort() })}
                  style={[styles.chip, isOn ? styles.chipOn : styles.chipOff]}
                >
                  <Text variant="bodySmall" style={isOn ? { color: "white" } : undefined}>
                    {t("en", name)}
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
      <SaveButton form={form} label={t("en", "journal.save")} />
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
