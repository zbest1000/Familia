import { t } from "@familia/copy";
import { color, radius, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert as RNAlert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { api } from "../lib/api";
import { whyFailed, whyTooLong } from "../lib/why-failed";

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
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={{ padding: space.s4 }}
    >
      <Text variant="h1">{t("en", "checkin.savedTitle")}</Text>
      <Card style={{ marginTop: space.s4 }}>
        <Text emphasis="secondary">{t("en", "checkin.saved")}</Text>
        <Pressable onPress={() => setDone(false)} style={[styles.primary, { marginTop: space.s4 }]}>
          <Text style={{ color: "white" }}>New check-in</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const [physical, setPhysical] = useState<Answer>();
  const [mental, setMental] = useState<Answer>();
  const [energy, setEnergy] = useState<Answer>();
  const [pain, setPain] = useState<Answer>();
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [freeText, setFreeText] = useState("");
  const [busy, setBusy] = useState(false);
  /** They tried to save it with nothing in it. */
  const [tried, setTried] = useState(false);

  const nothing =
    [physical, mental, energy, pain].every((answer) => answer === undefined) &&
    symptoms.length === 0 &&
    !freeText.trim();

  function toggleSymptom(s: string) {
    setSymptoms((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  async function onSave() {
    setTried(nothing);
    if (nothing) return;
    const tooLong = whyTooLong(t("en", "checkin.note"), freeText, "checkInNote");
    if (tooLong) {
      RNAlert.alert(t("en", "checkin.title"), tooLong);
      return;
    }
    setBusy(true);
    try {
      await api.submitCheckIn({
        physical,
        mental,
        energy,
        pain,
        symptoms,
        freeText: freeText.trim() || undefined,
      });
      onSaved();
    } catch (err) {
      RNAlert.alert(t("en", "checkin.title"), whyFailed(err, t("en", "checkin.failed")));
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={{ padding: space.s4 }}
    >
      <Text variant="h1">{t("en", "checkin.title")}</Text>
      <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
        {t("en", "checkin.intro")}
      </Text>

      <Card style={{ marginTop: space.s4 }}>
        <Question label="Physical" value={physical} onChange={setPhysical} />
        <Question label="Mental" value={mental} onChange={setMental} />
        <Question label="Energy" value={energy} onChange={setEnergy} />
        <Question
          label="Pain"
          hint={t("en", "checkin.pain.scale")}
          scores={[0, ...SCORES]}
          ends={PAIN_ENDS}
          value={pain}
          onChange={setPain}
        />

        <View style={{ marginTop: space.s5 }}>
          <Text variant="bodySmall">Anything in particular?</Text>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s2, marginTop: space.s2 }}
          >
            {SYMPTOMS.map((s) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                accessibilityLabel={s}
                accessibilityState={{ selected: symptoms.includes(s) }}
                onPress={() => toggleSymptom(s)}
                style={[styles.chip, symptoms.includes(s) ? styles.chipOn : styles.chipOff]}
              >
                <Text
                  variant="bodySmall"
                  style={symptoms.includes(s) ? { color: "white" } : undefined}
                >
                  {s}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={{ marginTop: space.s5 }}>
          <Text variant="bodySmall">{t("en", "checkin.note")}</Text>
          <TextInput
            accessibilityLabel={t("en", "checkin.note")}
            value={freeText}
            onChangeText={setFreeText}
            multiline
            numberOfLines={3}
            style={styles.textarea}
          />
        </View>

        {tried && nothing ? (
          <View accessibilityRole="alert" style={{ marginTop: space.s4 }}>
            <Text variant="bodySmall">{t("en", "checkin.nothing")}</Text>
          </View>
        ) : null}

        <Pressable
          disabled={busy}
          onPress={() => void onSave()}
          style={[styles.primary, { marginTop: space.s5 }, busy && { opacity: 0.5 }]}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={{ color: "white" }}>Save check-in</Text>
          )}
        </Pressable>
      </Card>
    </ScrollView>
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
  textarea: {
    marginTop: space.s2,
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: color.light.borderStrong,
    backgroundColor: color.light.surface0,
    minHeight: 80,
    textAlignVertical: "top",
  },
  primary: {
    paddingVertical: space.s3,
    borderRadius: radius.md,
    backgroundColor: color.light.textPrimary,
    alignItems: "center",
  },
});
