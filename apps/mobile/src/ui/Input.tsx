// The one place where the app uses the text field of the phone.

import { useEffect, useLayoutEffect, useState, type Ref } from "react";
import {
  Platform,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  type TextInputProps,
  type TextStyle,
} from "react-native";

type Props = Omit<TextInputProps, "value" | "defaultValue" | "onChange" | "onChangeText"> & {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (text: string) => void;
};

/** How long nobody types before a long text may be written again, in milliseconds. */
const RESTS = 700;

/** What the letters look like. React Native writes the text of a field again when it changes. */
function lookOf(style: TextInputProps["style"], fontScale: number): string {
  const { color, fontFamily, fontSize, fontStyle, fontWeight, letterSpacing, lineHeight } =
    (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const letters = [fontFamily, fontSize, fontStyle, fontWeight, letterSpacing, lineHeight];
  return JSON.stringify([color, ...letters, fontScale]);
}

/**
 * A `TextInput` whose text belongs to the phone while they type. `value` and `onChangeText` are as
 * usual, but on an iPhone `value` is only written into the field if it is not what the field has just
 * said: when a form is emptied, or when not every sign was taken.
 *
 * With a plain `value`, React Native writes each text back that it has just heard. On an iPhone that
 * also puts the cursor back to where it was then. Whoever types faster than the app answers goes on
 * there, in the middle of the text: "Testaminol 10 mg" became "Tinol 10 mgestam".
 */
export function Input({ value, onChangeText, style, ...rest }: Props) {
  const { fontScale } = useWindowDimensions();
  // What is no word of a language gets no red line below it either.
  const { multiline = false, spellCheck = rest.autoCorrect !== false } = rest;
  const look = lookOf(style, fontScale);
  /** `inField`: what the field has, as far as we know. `given`: what we last wrote into it. */
  const [known, setKnown] = useState({ inField: value, given: value, look });
  const isOther = value !== known.inField;
  // With other letters React Native writes `given` again, so it has to be what they have typed.
  const isNew = isOther || look !== known.look;
  const given = isNew ? value : known.given;
  useLayoutEffect(() => {
    if (isNew) setKnown({ inField: value, given: value, look });
  }, [isNew, value, look, known]);

  // A field of many lines only grows once React Native has written some text into it. It does so
  // while they rest, and once is enough.
  const waits = multiline && !isNew && given === "" && value !== "";
  useEffect(() => {
    if (!waits) return undefined;
    const rested = setTimeout(() => setKnown((was) => ({ ...was, given: was.inField })), RESTS);
    return () => clearTimeout(rested);
  }, [waits, value]);

  // On Android nobody saw the fault, so it stays as React Native means it.
  if (Platform.OS !== "ios") {
    return <TextInput {...{ ...rest, spellCheck, style, value, onChangeText }} />;
  }
  return (
    <TextInput
      {...rest}
      spellCheck={spellCheck}
      style={style}
      defaultValue={given}
      // Only now, and not in the next picture: then the text is theirs again.
      {...(isOther && { value })}
      onChangeText={(text) => {
        setKnown((was) => ({ ...was, inField: text }));
        onChangeText(text);
      }}
    />
  );
}
