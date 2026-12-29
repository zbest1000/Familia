import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, TextInput, useWindowDimensions, View } from "react-native";

import { DateField, OneChoice, Text } from "../ui";
import { fieldLook, useFocus } from "../ui/field-parts";
import { cursor } from "../ui/looks";

import type { DateParts } from "@familia/domain";

/** As wide as the month and the day above it. */
const WIDTH = 64;

/**
 * A date with a time, if they know it, on the clock of the person's country. The form has it that
 * way already (`onClock`).
 */
export function TimeField({
  name,
  label,
  value,
  onChange,
  problem,
  hasHalves,
  disabled,
}: {
  name: string;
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
  const box = (part: "hour" | "minute", title: CopyKey) => (
    <Box
      title={t("en", title)}
      question={label}
      problem={problem}
      disabled={disabled}
      // eslint-disable-next-line security/detect-object-injection -- one of two names
      value={value[part]}
      onType={(text) => change({ [part]: text })}
    />
  );
  return (
    <View style={styles.field}>
      <DateField {...{ name, label, value, onChange, problem, disabled }} canBeUnknown />
      <View style={styles.parts}>
        {box("hour", "date.hour")}
        {box("minute", "date.minute")}
        {hasHalves ? (
          <OneChoice
            label={`${label}: ${t("en", "date.half")}`}
            hidesLabel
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
    </View>
  );
}

function Box({
  title,
  question,
  value,
  onType,
  problem,
  disabled,
}: {
  title: string;
  question: string;
  value: string;
  onType: (text: string) => void;
  problem: string | null;
  disabled: boolean;
}) {
  const { isFocused, ...focus } = useFocus();
  const { fontScale } = useWindowDimensions();
  return (
    <View style={[styles.part, { width: WIDTH * Math.max(1, fontScale) }]}>
      <Text variant="label" emphasis="secondary">
        {title}
      </Text>
      <TextInput
        {...cursor}
        {...focus}
        accessibilityLabel={`${question}: ${title}`}
        accessibilityHint={problem ?? undefined}
        editable={!disabled}
        inputMode="numeric"
        maxLength={2}
        value={value}
        onChangeText={(text) => onType(text.replace(/\D/g, ""))}
        style={fieldLook({ focused: isFocused, wrong: !!problem, disabled })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s3 },
  parts: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: space.s2 },
  part: { gap: space.s1, maxWidth: "100%" },
});
