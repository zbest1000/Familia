import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { DateField, OneChoice, Text, TextField, useLargeText, Wrong } from "../../ui";

import { WRONG_ORDER, type Fields } from "./form";
import { KINDS } from "./words";

type Props = {
  fields: Fields;
  set: (some: Partial<Fields>) => void;
  problemOf: (field: keyof Fields) => string | null;
  disabled: boolean;
};

/** `hasKind`: it is a saved one, whose kind stays. */
export function MeasurementFields({ hasKind, ...props }: Props & { hasKind: boolean }) {
  const { fields, set, problemOf, disabled } = props;
  return (
    <>
      {hasKind ? null : (
        <OneChoice
          label={t("en", "measurements.kind")}
          choices={KINDS.map((value) => ({ value, label: t("en", `measurements.kind.${value}`) }))}
          value={fields.kind}
          onChange={(kind) => kind && set({ kind })}
          needed
          disabled={disabled}
        />
      )}
      <ReadingFields {...props} />
      <DateField
        name="date"
        label={t("en", "measurements.date")}
        value={fields.date}
        onChange={(date) => set({ date })}
        problem={problemOf("date")}
        needsDay
        quick
        disabled={disabled}
      />
      <TextField
        name="notes"
        label={t("en", "measurements.notes")}
        hint={t("en", "measurements.notes.hint")}
        value={fields.notes}
        onChange={(notes) => set({ notes })}
        problem={problemOf("notes")}
        lines={3}
        disabled={disabled}
      />
    </>
  );
}

/** The number, as large as it is on the page that shows it. */
function ReadingFields({ fields, set, problemOf, disabled }: Props) {
  const isLarge = useLargeText();
  const shared = (field: "weight" | "systolic" | "diastolic" | "perMinute") => ({
    name: field,
    label: t("en", `measurements.${field}`),
    // eslint-disable-next-line security/detect-object-injection -- one of four names
    value: fields[field],
    onChange: (text: string) => set({ [field]: text }),
    problem: problemOf(field),
    big: true,
    disabled,
  });
  if (fields.kind === "heart_rate") {
    const unit = t("en", "phone.num.unit.heart_rate");
    return (
      <View style={styles.together}>
        <TextField
          {...shared("perMinute")}
          label={t("en", "measurements.kind.heart_rate")}
          // It names the unit too, for who hears the page.
          hint={t("en", "phone.num.heartRate.hint")}
          inputMode="numeric"
          unit={isLarge ? undefined : unit}
        />
        {/* Beside large numbers there is no room for so many words. */}
        {isLarge ? <Text emphasis="secondary">{unit}</Text> : null}
      </View>
    );
  }
  if (fields.kind === "blood_pressure") {
    // About both of them, so it has the whole line below them.
    const ofBoth = problemOf("diastolic") === WRONG_ORDER ? WRONG_ORDER : null;
    const lower = shared("diastolic");
    return (
      <View style={styles.together}>
        <Text variant="bodySmall" emphasis="secondary">
          {t("en", "phone.num.pressure.hint")}
        </Text>
        <View style={isLarge ? styles.below : styles.beside}>
          <View style={!isLarge && styles.half}>
            <TextField
              {...shared("systolic")}
              isWrong={ofBoth !== null}
              inputMode="numeric"
              next="diastolic"
            />
          </View>
          <View style={!isLarge && styles.half}>
            <TextField
              {...lower}
              problem={ofBoth ? null : lower.problem}
              isWrong={ofBoth !== null}
              // The page goes here if they are the wrong way round, and then that is said at once.
              accessibilityLabel={ofBoth ? `${lower.label}. ${ofBoth}` : lower.label}
              inputMode="numeric"
            />
          </View>
        </View>
        {ofBoth ? <Wrong text={ofBoth} /> : null}
      </View>
    );
  }
  return (
    <View style={styles.together}>
      <TextField
        {...shared("weight")}
        inputMode="decimal"
        unit={t("en", `phone.num.unit.${fields.unit}`)}
      />
      {/* Close below the number, because it says what the number is. */}
      <OneChoice
        label={t("en", "measurements.unit")}
        hidesLabel
        choices={(["kg", "lb"] as const).map((value) => ({
          value,
          label: t("en", `measurements.unit.${value}`),
        }))}
        value={fields.unit}
        onChange={(unit) => unit && set({ unit })}
        needed
        disabled={disabled}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  together: { gap: space.s3 },
  beside: { flexDirection: "row", gap: space.s3 },
  below: { gap: space.s5 },
  half: { flex: 1 },
});
