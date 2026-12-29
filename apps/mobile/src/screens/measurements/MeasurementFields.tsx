import { t } from "@familia/copy";
import { StyleSheet } from "react-native";

import { DateField, OneChoice, Text, TextField } from "../../ui";

import { KINDS } from "./words";

import type { Fields } from "./form";

type Props = {
  fields: Fields;
  set: (some: Partial<Fields>) => void;
  problemOf: (field: keyof Fields) => string | null;
  disabled: boolean;
};

/** The kind of a saved one stays: a weight can't become a blood pressure. */
export function MeasurementFields({ hasKind, ...props }: Props & { hasKind: boolean }) {
  const { fields, set, problemOf, disabled } = props;
  return (
    <>
      {hasKind ? (
        <Text style={styles.kind}>{t("en", `measurements.kind.${fields.kind}`)}</Text>
      ) : (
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
        label={t("en", "measurements.date")}
        value={fields.date}
        onChange={(date) => set({ date })}
        problem={problemOf("date")}
        needsDay
        disabled={disabled}
      />
      <TextField
        label={t("en", "measurements.notes")}
        hint={t("en", "measurements.notes.hint")}
        value={fields.notes}
        onChange={(notes) => set({ notes })}
        problem={problemOf("notes")}
        lines={2}
        disabled={disabled}
      />
    </>
  );
}

function ReadingFields({ fields, set, problemOf, disabled }: Props) {
  const whole = (field: "systolic" | "diastolic" | "perMinute") => (
    <TextField
      key={field}
      label={t("en", `measurements.${field}`)}
      hint={t("en", `measurements.${field}.hint`)}
      inputMode="numeric"
      // eslint-disable-next-line security/detect-object-injection -- one of three names
      value={fields[field]}
      onChange={(text) => set({ [field]: text })}
      problem={problemOf(field)}
      disabled={disabled}
    />
  );
  if (fields.kind === "heart_rate") return whole("perMinute");
  if (fields.kind === "blood_pressure") return <>{[whole("systolic"), whole("diastolic")]}</>;
  return (
    <>
      <TextField
        label={t("en", "measurements.weight")}
        inputMode="decimal"
        value={fields.weight}
        onChange={(weight) => set({ weight })}
        problem={problemOf("weight")}
        disabled={disabled}
      />
      <OneChoice
        label={t("en", "measurements.unit")}
        choices={(["kg", "lb"] as const).map((value) => ({
          value,
          label: t("en", `measurements.unit.${value}`),
        }))}
        value={fields.unit}
        onChange={(unit) => unit && set({ unit })}
        needed
        disabled={disabled}
      />
    </>
  );
}

const styles = StyleSheet.create({ kind: { fontWeight: "500" } });
