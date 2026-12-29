// The one field for a code, wherever the app asks for one, and the address that a code was sent to.

import { space } from "@familia/tokens";
import { InCard, LETTERS, Text } from "@familia/ui-mobile";
import { useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";

import { fieldLook, Input, Question, useFocus, usePage } from "../../ui";
import { cursor, MOST_WIDE } from "../../ui/looks";
import { emailToRead } from "../email";

/** The sizes for a code, the largest first. Those for many wrong guesses are longer than others. */
const SIZES = [
  { ...LETTERS.number, letterSpacing: 6 },
  { ...LETTERS.h1, letterSpacing: 4 },
  { ...LETTERS.h2, letterSpacing: 2 },
  { ...LETTERS.body, letterSpacing: 0 },
] as const;
/** How wide a letter is at most, as a part of its size. */
const WIDTH_OF_LETTER = 0.72;
/** Every code of eight digits fits into it, so that the letters don't change with each digit. */
const USUAL = 8;

/** The largest letters that a code has room for. */
export function sizeOfCode(length: number, width: number, fontScale: number) {
  const count = Math.max(length, USUAL);
  const fits = ({ fontSize, letterSpacing }: (typeof SIZES)[number]) =>
    count * (fontSize * fontScale * WIDTH_OF_LETTER + letterSpacing) <= width;
  return SIZES.find(fits) ?? SIZES[SIZES.length - 1];
}

/** How long nobody types before the letters may get another size, in milliseconds. */
const RESTS = 700;

/**
 * For how many letters the field has its size now. What was filled in at once counts at once. While
 * they type, a longer code goes on at the side and gets its size when they rest: the letters would
 * change under their fingers, and on an iPhone the text is written again with each new size.
 */
function useSizedFor(length: number): number {
  const [sizedFor, setSizedFor] = useState(length);
  const [before, setBefore] = useState(length);
  if (before !== length) {
    setBefore(length);
    if (Math.abs(length - before) > 1) setSizedFor(length);
  }
  useEffect(() => {
    const rested = setTimeout(() => setSizedFor(length), RESTS);
    return () => clearTimeout(rested);
  }, [length]);
  return sizedFor;
}

/** Its name, for `showField` and `focusField` of the page. There is one on a page. */
export const CODE = "code";

/**
 * One wide field for a code. It never says how long a code is, and its keyboard has letters: there
 * are codes of digits and codes of both. While a code is sent, leave the field on and take no
 * letters: turning it off would close the keyboard.
 */
export function CodeField({
  label,
  hidesLabel = false,
  onlyDigits = false,
  value,
  onChange,
  onReturn,
  problem,
}: {
  label: string;
  hidesLabel?: boolean;
  /** Only where no code with letters is taken. */
  onlyDigits?: boolean;
  value: string;
  onChange: (text: string) => void;
  onReturn: () => void;
  problem: string | null;
}) {
  const input = useRef<TextInput>(null);
  const { isFocused, ...focus } = useFocus();
  const { width, fontScale } = useWindowDimensions();
  const isInCard = useContext(InCard);
  // Without the sides of the page and of the field, and of the card around it.
  const room = Math.min(width, MOST_WIDE) - (isInCard ? 6 : 4) * space.s4;
  const sizedFor = useSizedFor(value.length);
  const { fontFamily, fontSize, letterSpacing } = sizeOfCode(sizedFor, room, fontScale);
  return (
    <Question {...{ label, hidesLabel, problem, input }} name={CODE}>
      <Input
        {...cursor}
        {...focus}
        {...(onlyDigits && { inputMode: "numeric" as const })}
        ref={input}
        accessibilityLabel={label}
        accessibilityHint={problem ?? undefined}
        value={value}
        onChangeText={onChange}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={60}
        returnKeyType="go"
        // The keyboard stays, in case it is wrong.
        submitBehavior="submit"
        onSubmitEditing={onReturn}
        style={[
          ...fieldLook({ focused: isFocused, wrong: !!problem, disabled: false }),
          styles.code,
          { fontFamily, fontSize, letterSpacing },
        ]}
      />
    </Question>
  );
}

/**
 * Says aloud what is wrong with a field that gets the focus now. If it had the focus already, a screen
 * reader says nothing by itself. Else it reads this with the field, and once is enough.
 */
export function sayWrong(text: string): void {
  if (TextInput.State.currentlyFocusedInput()) AccessibilityInfo.announceForAccessibility(text);
}

/** Once a code is wrong, its field has the focus again, for the next one. */
export function useWrongCode(problem: string | null): void {
  const { focusField } = usePage();
  useEffect(() => {
    if (!problem) return;
    sayWrong(problem);
    focusField(CODE);
  }, [problem, focusField]);
}

/** Where a code goes or went: the address has a line of its own, so that it is easy to check. */
export function SentTo({ words, email }: { words: string; email: string }) {
  return (
    <View accessible accessibilityLabel={`${words} ${email}`}>
      <Text emphasis="secondary">{words}</Text>
      <Text strong>{emailToRead(email)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ code: { minHeight: 72 } });
