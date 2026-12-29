import { space } from "@familia/tokens";
import { FONTS, LETTERS, Text } from "@familia/ui-mobile";
import { useRef } from "react";
import { StyleSheet, View, type TextInput, type TextInputProps } from "react-native";

import { fieldLook, Question, useFocus } from "./field-parts";
import { Input } from "./Input";
import { cursor } from "./looks";
import { usePage } from "./page";
import { useGrown } from "./phone";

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
  /** More than the label, for a screen reader, where several fields have the same one. */
  accessibilityLabel?: string;
  value: string;
  onChange: (text: string) => void;
  /** What helps to fill it in, below the label. */
  hint?: string | undefined;
  /** What is wrong with it, below it. */
  problem?: string | null;
  /** Only the red edge: what is wrong stands somewhere else, for several fields at once. */
  isWrong?: boolean;
  /** How many lines it shows. More than one: they can write several, and it grows up to 8. */
  lines?: number;
  disabled?: boolean;
  /** Its name in `useForm`, so that the page can go to it if something is wrong with it. */
  name?: string;
  /** The `name` of the field that Return goes to. Without one, it closes the keyboard. */
  next?: string | undefined;
  hidesLabel?: boolean;
  /** For the one number that a page is about. */
  big?: boolean;
  /**
   * The name of a medicine, a person or a place, which no dictionary knows: the phone doesn't
   * correct it and draws no red line below it.
   */
  isName?: boolean;
  /** Behind what they type, such as "kg". Say it in the label or the hint too. */
  unit?: string | undefined;
};

const MOST_LINES = 8;

/** A field with its label, and with what is wrong with it. */
export function TextField({
  label,
  accessibilityLabel = label,
  value,
  onChange,
  hint,
  problem,
  isWrong = false,
  lines = 1,
  disabled = false,
  name,
  next,
  hidesLabel = false,
  big = false,
  isName = false,
  unit,
  onSubmitEditing,
  ...rest
}: Props) {
  const input = useRef<TextInput>(null);
  const { isFocused, ...focus } = useFocus();
  const { focusField } = usePage();
  const grown = useGrown();
  const highOf = (count: number) => count * grown(LETTERS.body.lineHeight) + 2 * space.s3;
  return (
    <Question {...{ label, hint, problem, name, hidesLabel, input }} isLong={lines > 1}>
      <View style={styles.line}>
        <Input
          {...(next !== undefined && {
            returnKeyType: "next" as const,
            // The keyboard stays open for the next one.
            submitBehavior: "submit" as const,
          })}
          {...(isName && { autoCorrect: false })}
          {...rest}
          {...cursor}
          {...focus}
          ref={input}
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={problem ?? hint}
          accessibilityState={{ disabled }}
          editable={!disabled}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={(event) => {
            onSubmitEditing?.(event);
            if (next !== undefined) focusField(next);
          }}
          multiline={lines > 1}
          style={[
            ...fieldLook({ focused: isFocused, wrong: isWrong || !!problem, disabled }),
            styles.input,
            big && styles.big,
            lines > 1 && {
              minHeight: highOf(lines),
              maxHeight: highOf(Math.max(lines, MOST_LINES)),
              textAlignVertical: "top" as const,
            },
          ]}
        />
        {unit ? (
          // Their screen reader has it from the label.
          <Text emphasis="secondary" accessible={false} importantForAccessibility="no">
            {unit}
          </Text>
        ) : null}
      </View>
    </Question>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: space.s3 },
  input: { flex: 1 },
  big: { minHeight: 72, fontFamily: FONTS.medium, fontSize: 36 },
});
