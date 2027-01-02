// What every question of a form has: its words, what helps, and what is wrong with it.

import { space } from "@familia/tokens";
import { InCard, LETTERS, Text } from "@familia/ui-mobile";
import { useContext, useRef, useState, type ReactNode, type RefObject } from "react";
import {
  Keyboard,
  Pressable,
  StyleSheet,
  View,
  type Text as RNText,
  type TextInput,
} from "react-native";

import { Icon, ICONS } from "./Icon";
import { colors, looks, MIN_TARGET } from "./looks";
import { readFrom, useFindable, usePage, WholeContext } from "./page";
import { focusInput, useGrown, useSignScale } from "./phone";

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
      <Signed variant="bodySmall" lines={ICONS.wrong} color={colors.alarm} text={text} />
    </View>
  );
}

/** Words behind a sign of 16 to 20 dp, which stands in the middle of their first line. */
export function Signed({
  lines,
  text,
  color = colors.text,
  variant = "body",
  strong = false,
  most,
}: {
  /** One of `ICONS`. */
  lines: string;
  text: string;
  color?: string;
  variant?: "body" | "bodySmall";
  strong?: boolean;
  /** At most so many lines. Only for what is said as a whole somewhere else. */
  most?: number | undefined;
}) {
  const grown = useGrown();
  // eslint-disable-next-line security/detect-object-injection -- one of two names
  const { lineHeight } = LETTERS[variant];
  return (
    <View style={styles.signed}>
      <View style={[styles.sign, { height: grown(lineHeight) }]}>
        <Icon grows lines={lines} color={color} size={variant === "body" ? 20 : 16} />
      </View>
      <Text
        variant={variant}
        strong={strong}
        {...(most && { numberOfLines: most })}
        style={{ ...styles.signedWords, color }}
      >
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
  isLong = false,
  beside,
  after,
  children,
}: Asked & {
  input?: RefObject<TextInput | null> | undefined;
  /** They can write many lines. */
  isLong?: boolean;
  /** At the right end of the question. Its line is then as high with it as without: give null. */
  beside?: ReactNode;
  /** Another way to answer, below what is wrong, such as "I don't know". */
  after?: ReactNode;
  children: ReactNode;
}) {
  const isInCard = useContext(InCard);
  const asked = useRef<RNText>(null);
  const wrong = useRef<View>(null);
  const { typesIn } = usePage();
  const whole = useContext(WholeContext);
  const box = useFindable(
    name,
    label,
    () => {
      if (input) return focusInput(input);
      // The keyboard of the field before is only in the way of the answers.
      Keyboard.dismiss();
      readFrom(hidesLabel ? wrong : asked);
    },
    input !== undefined,
  );
  return (
    <View
      ref={box}
      collapsable={false}
      // From any field in it. The phone itself only moves the line where they write above the
      // keyboard, and not what is wrong with it.
      onFocus={() => typesIn({ box, whole, isLong })}
      style={styles.question}
    >
      {hidesLabel ? null : (
        <View style={[styles.line, beside !== undefined && styles.lineWithMore]}>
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
      {after}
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
  note,
  accessibilityLabel,
  isOn,
  onChange,
  disabled = false,
}: {
  label: string;
  /** What belongs to it, below its words. */
  note?: string | undefined;
  /** More than the label, for a screen reader. */
  accessibilityLabel?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  disabled?: boolean;
}) {
  const scale = useSignScale();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel ?? [label, note].filter(Boolean).join(", ")}
      accessibilityState={{ checked: isOn, disabled }}
      disabled={disabled}
      onPress={() => onChange(!isOn)}
      style={styles.checkbox}
    >
      <View
        style={[
          styles.box,
          { width: BOX * scale, height: BOX * scale },
          isOn && styles.boxOn,
          disabled && styles.boxOff,
        ]}
      >
        {isOn ? <Icon grows lines={ICONS.tick} color={colors.chosenEdge} size={20} /> : null}
      </View>
      {note ? (
        <View style={styles.noted}>
          <Text {...(disabled && { style: styles.offWords })}>{label}</Text>
          <Text variant="bodySmall" emphasis="secondary">
            {note}
          </Text>
        </View>
      ) : (
        <Text style={disabled ? styles.offWords : styles.words}>{label}</Text>
      )}
    </Pressable>
  );
}

const BOX = 28;

const styles = StyleSheet.create({
  question: { gap: space.s1 },
  line: { flexDirection: "row", alignItems: "center", columnGap: space.s3 },
  // As high as a button, and no more room around the words than elsewhere.
  lineWithMore: { minHeight: MIN_TARGET, marginTop: -space.s3, marginBottom: -space.s2 },
  label: { flexShrink: 1, flexGrow: 1 },
  answer: { paddingTop: space.s1 },
  wrong: { paddingTop: space.s1 },
  signed: { flexDirection: "row", gap: space.s2, maxWidth: "100%" },
  sign: { justifyContent: "center" },
  signedWords: { flexShrink: 1 },
  checkbox: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  box: {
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
  noted: { flexShrink: 1, gap: 2, paddingVertical: space.s1 },
  offWords: { flexShrink: 1, color: colors.offText },
});
