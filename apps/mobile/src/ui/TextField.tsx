import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { looks } from "./looks";

type Props = Pick<
  TextInputProps,
  | "autoCapitalize"
  | "autoComplete"
  | "autoCorrect"
  | "inputMode"
  | "keyboardType"
  | "maxLength"
  | "onSubmitEditing"
  | "returnKeyType"
> & {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** What helps to fill it in, below the label. */
  hint?: string | undefined;
  /** What is wrong with it, below it. */
  problem?: string | null;
  /** How many lines it shows. More than one: they can write several. */
  lines?: number;
  disabled?: boolean;
};

/** A field with its label, and with what is wrong with it. */
export function TextField({
  label,
  value,
  onChange,
  hint,
  problem,
  lines = 1,
  disabled = false,
  ...rest
}: Props) {
  return (
    <View style={styles.field}>
      <Text variant="bodySmall" style={styles.label}>
        {label}
      </Text>
      {hint ? (
        <Text variant="bodySmall" emphasis="secondary">
          {hint}
        </Text>
      ) : null}
      <TextInput
        {...rest}
        accessibilityLabel={label}
        accessibilityHint={problem ?? hint}
        accessibilityState={{ disabled }}
        editable={!disabled}
        value={value}
        onChangeText={onChange}
        multiline={lines > 1}
        style={[
          looks.field,
          lines > 1 && { minHeight: lines * 24 + 20, textAlignVertical: "top" as const },
          problem ? looks.fieldWrong : undefined,
        ]}
      />
      {problem ? (
        <Text variant="bodySmall" style={looks.problem}>
          {problem}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s1 },
  label: { fontWeight: "500" },
});
