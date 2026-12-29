// What every question of a form has: its words, what helps, and what is wrong with it.

import { space } from "@familia/tokens";
import { InCard, Text } from "@familia/ui-mobile";
import { useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import { Pressable, StyleSheet, View, type Text as RNText, type TextInput } from "react-native";

import { Icon, ICONS } from "./Icon";
import { colors, looks, MIN_TARGET } from "./looks";
import { readFrom, useFindable } from "./page";

export type Asked = {
  /** The question. */
  label: string;
  /** What helps to answer it, below the question. */
  hint?: string | undefined;
  /** What is wrong with it, below it. */
  problem?: string | null | undefined;
  /** Its name in `useForm`, so that the page can go to it if something is wrong with it. */
  name?: string | undefined;
  /** For when it is above already. A screen reader still says it with each answer. */
  hidesLabel?: boolean;
};

/** A line with a small sign, because a color alone says nothing. */
export function Wrong({ text, ref }: { text: string; ref?: RefObject<View | null> }) {
  return (
    <View ref={ref} accessible style={styles.wrong}>
      <View style={styles.sign}>
        <Icon lines={ICONS.wrong} color={colors.alarm} size={16} />
      </View>
      <Text variant="bodySmall" style={styles.wrongWords}>
        {text}
      </Text>
    </View>
  );
}

/** `input` is where they type. Without one, a screen reader goes to the question. */
export function Question({
  label,
  hint,
  problem,
  name,
  hidesLabel = false,
  input,
  beside,
  children,
}: Asked & {
  input?: RefObject<TextInput | null>;
  /** At the right end of the question. */
  beside?: ReactNode;
  children: ReactNode;
}) {
  const isInCard = useContext(InCard);
  const asked = useRef<RNText>(null);
  const wrong = useRef<View>(null);
  const box = useFindable(name, label, () => {
    if (input) input.current?.focus();
    else readFrom(hidesLabel ? wrong : asked);
  });
  return (
    <View ref={box} collapsable={false} style={styles.question}>
      {hidesLabel ? null : (
        <View style={styles.line}>
          <Text
            ref={asked}
            variant={isInCard ? "body" : "h3"}
            strong
            // The focus comes here if it is wrong, and then that is said at once.
            {...(problem && {
              accessibilityLabel: `${label}${/[.?!]$/.test(label) ? "" : "."} ${problem}`,
            })}
            style={styles.label}
          >
            {label}
          </Text>
          {beside}
        </View>
      )}
      {hint ? (
        <Text variant="bodySmall" emphasis="secondary">
          {hint}
        </Text>
      ) : null}
      <View style={styles.answer}>{children}</View>
      {problem ? <Wrong ref={wrong} text={problem} /> : null}
    </View>
  );
}

/** Whether they type in it now, for its edge. */
export function useFocus() {
  const [isFocused, setFocused] = useState(false);
  return {
    isFocused,
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}

/** The look of a field, by what is going on with it. */
export const fieldLook = (is: { focused: boolean; wrong: boolean; disabled: boolean }) => [
  looks.field,
  is.focused && looks.fieldFocus,
  is.wrong && looks.fieldWrong,
  is.disabled && looks.fieldOff,
];

/** One thing that is so or not so. Its words are the whole answer. */
export function Checkbox({
  label,
  accessibilityLabel,
  isOn,
  onChange,
  disabled = false,
}: {
  label: string;
  /** More than the label, for a screen reader. */
  accessibilityLabel?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ checked: isOn, disabled }}
      disabled={disabled}
      onPress={() => onChange(!isOn)}
      style={styles.checkbox}
    >
      <View style={[styles.box, isOn && styles.boxOn, disabled && styles.boxOff]}>
        {isOn ? <Icon lines={ICONS.tick} color={colors.chosenEdge} size={20} /> : null}
      </View>
      <Text style={disabled ? styles.offWords : styles.words}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  question: { gap: space.s1 },
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: space.s3 },
  label: { flexShrink: 1, flexGrow: 1 },
  answer: { paddingTop: space.s1 },
  wrong: { flexDirection: "row", gap: space.s2, paddingTop: space.s1 },
  sign: { height: 21, justifyContent: "center" },
  wrongWords: { flexShrink: 1, color: colors.alarm },
  checkbox: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  box: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.edge,
    backgroundColor: colors.page,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { borderWidth: 2, borderColor: colors.chosenEdge, backgroundColor: colors.chosen },
  boxOff: { backgroundColor: colors.soft, borderColor: colors.hairline },
  words: { flexShrink: 1 },
  offWords: { flexShrink: 1, color: colors.offText },
});
