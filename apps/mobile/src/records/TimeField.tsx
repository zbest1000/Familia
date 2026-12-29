import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, TextInput, View } from "react-native";

import { DateField, OneChoice, Text } from "../ui";
import { looks } from "../ui/looks";

import type { DateParts } from "@familia/domain";

/**
 * A date with a time, if they know it, on the clock of the person's country. The form has it that
 * way already (`onClock`).
 */
export function TimeField({
  label,
  value,
  onChange,
  problem,
  hasHalves,
  disabled,
}: {
  label: string;
  value: DateParts;
  onChange: (value: DateParts) => void;
  problem: string | null;
  /** Whether the clock there has AM and PM. */
  hasHalves: boolean;
  disabled: boolean;
}) {
  function change(some: Partial<DateParts>) {
    const next = { ...value, ...some, unknown: false };
    if (!hasHalves) next.clock = next.hour || next.minute ? "24" : "";
    onChange(next);
  }
  const box = (part: "hour" | "minute", name: CopyKey) => (
    <View style={styles.part}>
      <Text variant="label" emphasis="secondary">
        {t("en", name)}
      </Text>
      <TextInput
        accessibilityLabel={`${label}: ${t("en", name)}`}
        accessibilityHint={problem ?? undefined}
        editable={!disabled}
        inputMode="numeric"
        maxLength={2}
        // eslint-disable-next-line security/detect-object-injection -- one of two names
        value={value[part]}
        onChangeText={(text) => change({ [part]: text.replace(/\D/g, "") })}
        style={[looks.field, problem ? looks.fieldWrong : undefined]}
      />
    </View>
  );
  return (
    <View style={styles.field}>
      <DateField {...{ label, value, onChange, problem, disabled }} canBeUnknown />
      <View style={styles.parts}>
        {box("hour", "date.hour")}
        {box("minute", "date.minute")}
      </View>
      {hasHalves ? (
        <OneChoice
          label={`${label}: ${t("en", "date.half")}`}
          choices={[
            { value: "am", label: t("en", "date.am") },
            { value: "pm", label: t("en", "date.pm") },
          ]}
          value={value.clock}
          onChange={(clock) => change({ clock: (clock ?? "") as DateParts["clock"] })}
          disabled={disabled}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s2 },
  parts: { flexDirection: "row", flexWrap: "wrap", gap: space.s2 },
  part: { flexGrow: 1, flexBasis: 88, gap: space.s1 },
});
