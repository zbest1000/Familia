import { space } from "@familia/tokens";
import { FONTS, Text } from "@familia/ui-mobile";
import { createContext, useContext, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type TextLayoutLine,
  type ViewStyle,
} from "react-native";

import { keepNumber } from "../lib/one-line";

import { Icon, ICONS } from "./Icon";
import { colors, corners, MIN_TARGET, MOST_WIDE_BUTTON } from "./looks";
import { useLargeText, useSignScale } from "./phone";

/**
 * `main` is what the page is for, and there is at most one. `second` stands beside or below it,
 * `quiet` is a way on, and `light` is for a dark ground. `danger` is for what can't be undone, in
 * a `Sheet`. `call` is only for the emergency number.
 */
export type ButtonLook = "main" | "second" | "light" | "quiet" | "danger" | "call";

type Props = {
  label: string;
  onPress: () => void;
  look?: ButtonLook;
  /** As wide as its words, for a card or a row. */
  compact?: boolean;
  /** One of `ICONS`, in front of the words. */
  icon?: string;
  /** It works on it. Then it can't be pressed. */
  busy?: boolean;
  /**
   * What it says meanwhile, if it is as wide as the page. One that is as wide as its words keeps
   * them, and only a screen reader hears this: it would get wider under their thumb.
   */
  busyLabel?: string;
  /** If there is a reason, write it above the button. */
  disabled?: boolean;
  /** `link` for what opens something outside of the app. */
  role?: "button" | "link";
  /** More than the label, for a screen reader, such as "Remove Ibuprofen". Begin with the label. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
};

/** From this size of text on, not every phone number has room in one line of a button: see `CallPhone`. */
export const LARGE_FOR_NUMBERS = 1.45;

/** What a press looks like: Android draws its own wave. */
const WAVE = {
  main: colors.actPressed,
  danger: colors.alarmPressed,
  call: colors.alarmPressed,
  second: colors.hairline,
  light: colors.hairline,
  quiet: colors.hairline,
} as const;

export function Button({
  label,
  onPress,
  look = "main",
  compact = false,
  icon,
  busy = false,
  busyLabel,
  disabled = false,
  role = "button",
  accessibilityLabel,
  accessibilityHint,
  style,
}: Props) {
  const isBeside = useContext(InButtons);
  const fills = useContext(FillsWidth) && !compact && look === "second";
  const isVeryLarge = useLargeText(LARGE_FOR_NUMBERS);
  const scale = useSignScale();
  const isOff = busy || disabled;
  const color = colorOf(look, isOff);
  const isWide = WIDE.includes(look) && !compact && !isBeside;
  const lines = look === "call" ? ICONS.phone : icon;
  // A phone number stands in one line as long as it has room in one.
  const words = keepNumber(busy && busyLabel && isWide ? busyLabel : label, !isVeryLarge);
  // It has no free room at its sides, so the spinner stands in the place of its words or of its sign.
  const isOver = busy && look === "quiet" && !lines;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? (busy ? (busyLabel ?? label) : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy, disabled: isOff }}
      disabled={isOff}
      onPress={onPress}
      // eslint-disable-next-line security/detect-object-injection -- one of our own names
      android_ripple={{ color: WAVE[look] }}
      style={({ pressed }) => [
        styles.button,
        // eslint-disable-next-line security/detect-object-injection -- one of our own names
        styles[look],
        (compact || isBeside) && styles.compact,
        fills && styles.fills,
        pressed && pressedOf(look),
        isOff && offOf(look),
        style,
        // The spinner takes its room from both sides, so the button stays as wide as it was.
        busy && !lines && !isWide && !fills && look !== "quiet" && styles.busy,
      ]}
    >
      {busy ? (
        <ActivityIndicator
          size="small"
          color={color}
          style={
            isOver ? styles.over : [styles.spinner, look === "quiet" && { width: SPINNER * scale }]
          }
        />
      ) : lines ? (
        <Icon grows lines={lines} color={color} size={look === "call" ? 28 : 20} />
      ) : null}
      {look === "quiet" ? (
        <Underlined color={color} isHidden={isOver}>
          {words}
        </Underlined>
      ) : (
        <Text
          variant={look === "call" ? "h2" : "body"}
          style={StyleSheet.flatten([styles.words, (lines || busy) && styles.behind, { color }])}
        >
          {words}
        </Text>
      )}
    </Pressable>
  );
}

/**
 * Words with a thin line below each line of them. The one that the typeface brings is as thick as a
 * bar, and an edge below all of them would look like a rule across the page.
 */
function Underlined({
  color,
  isHidden,
  children,
}: {
  color: string;
  /** They only keep their place. */
  isHidden: boolean;
  children: string;
}) {
  const [lines, setLines] = useState<Pick<TextLayoutLine, "x" | "y" | "width" | "height">[]>([]);
  const isOne = lines.length < 2;
  return (
    <View style={[styles.underlined, isHidden && styles.hidden]}>
      <Text
        onTextLayout={({ nativeEvent }) => setLines(nativeEvent.lines)}
        style={{
          ...styles.link,
          color,
          // Always as high, so that nothing moves once the lines are known.
          borderBottomColor: isOne ? color : "transparent",
        }}
      >
        {children}
      </Text>
      {isOne
        ? null
        : lines.map(({ x, y, width, height }, at) => (
            <View
              key={at}
              style={[
                styles.under,
                { left: x, top: y + height - 1, width, backgroundColor: color },
              ]}
            />
          ))}
    </View>
  );
}

/** As wide as the page, unless they are `compact`. */
const WIDE: readonly ButtonLook[] = ["main", "danger", "call"];

function colorOf(look: ButtonLook, isOff: boolean): string {
  if (isOff) return colors.offText;
  return look === "main" || look === "danger" || look === "call" ? colors.onAct : colors.text;
}

function pressedOf(look: ButtonLook): ViewStyle | undefined {
  if (Platform.OS === "android") return undefined;
  if (look === "main") return { backgroundColor: colors.actPressed };
  if (look === "danger" || look === "call") return { backgroundColor: colors.alarmPressed };
  return { backgroundColor: colors.soft };
}

const offOf = (look: ButtonLook): ViewStyle | undefined =>
  look === "quiet" ? undefined : { backgroundColor: colors.off, borderColor: colors.off };

/** Whether it is one of `Buttons`. Beside each other, they are all as high as each other and as wide as their words. */
export const InButtons = createContext(false);

/** Whether it stands in the foot of a `Sheet`, where all of them are as wide as each other. */
export const FillsWidth = createContext(false);

/** Two buttons, or some more. They go below each other if they don't fit. The main one is first. */
export function Buttons({ children }: { children: ReactNode }) {
  return (
    <InButtons value={true}>
      <View style={styles.buttons}>{children}</View>
    </InButtons>
  );
}

/** Adds one more to a list, at the end of the line of the title: see `action` of `Screen`. */
export function Add({
  label,
  name,
  onPress,
}: {
  label: string;
  /** All of it, for a screen reader, such as "Add a medication". */
  name: string;
  onPress: () => void;
}) {
  return (
    <Button
      look="second"
      compact
      icon={ICONS.add}
      label={label}
      accessibilityLabel={name}
      onPress={onPress}
      style={styles.add}
    />
  );
}

/** Only a sign, for where there is no room for a word, such as a call beside a name. */
export function RoundButton({
  icon,
  label,
  onPress,
  role = "button",
  disabled = false,
  hasEdge = true,
  onPicture = false,
  isOver = false,
}: {
  /** One of `ICONS`. */
  icon: string;
  /** What it does, for a screen reader. */
  label: string;
  onPress: () => void;
  role?: "button" | "link";
  disabled?: boolean;
  hasEdge?: boolean;
  /** White on dark, so that it can be seen on any part of the sky. */
  onPicture?: boolean;
  /** With `onPicture`: other things move under it, dark or white, and none of them shines through. */
  isOver?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: onPicture ? colors.actPressed : colors.hairline }}
      style={({ pressed }) => [
        styles.round,
        hasEdge && !onPicture && styles.roundEdge,
        onPicture && styles.roundOnPicture,
        isOver && styles.roundOver,
        pressed && pressedOf(onPicture ? "main" : "second"),
      ]}
    >
      <Icon
        lines={icon}
        color={onPicture ? colors.onAct : disabled ? colors.chevron : colors.text}
      />
    </Pressable>
  );
}

const SPINNER = 20;

const styles = StyleSheet.create({
  button: {
    minHeight: MIN_TARGET,
    minWidth: MIN_TARGET,
    flexDirection: "row",
    gap: space.s2,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingHorizontal: space.s6,
    paddingVertical: space.s2,
    borderRadius: corners.pill,
    // So that the ripple of Android stays inside the corners.
    overflow: "hidden",
  },
  main: {
    minHeight: 52,
    alignSelf: "stretch",
    maxWidth: MOST_WIDE_BUTTON,
    backgroundColor: colors.act,
  },
  danger: {
    minHeight: 52,
    alignSelf: "stretch",
    maxWidth: MOST_WIDE_BUTTON,
    backgroundColor: colors.alarm,
  },
  call: {
    minHeight: 64,
    alignSelf: "stretch",
    maxWidth: MOST_WIDE_BUTTON,
    gap: space.s3,
    backgroundColor: colors.alarm,
  },
  fills: { minHeight: 52, alignSelf: "stretch", maxWidth: MOST_WIDE_BUTTON },
  second: { backgroundColor: colors.page, borderWidth: 1.5, borderColor: colors.edge },
  light: { backgroundColor: colors.page },
  quiet: { paddingHorizontal: 0, borderRadius: 0, justifyContent: "flex-start" },
  compact: { minHeight: MIN_TARGET, alignSelf: "flex-start" },
  words: { flexShrink: 1, fontFamily: FONTS.medium, textAlign: "center" },
  // Close to its sign, also in two lines.
  behind: { textAlign: "left" },
  underlined: { flexShrink: 1 },
  link: { fontFamily: FONTS.regular, borderBottomWidth: 1 },
  under: { position: "absolute", height: 1 },
  busy: { paddingHorizontal: space.s6 - (SPINNER + space.s2) / 2 },
  hidden: { opacity: 0 },
  over: { ...StyleSheet.absoluteFill },
  spinner: { width: SPINNER, height: SPINNER },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s3 },
  add: { paddingLeft: space.s3, paddingRight: space.s4, gap: space.s1 },
  round: {
    width: MIN_TARGET,
    height: MIN_TARGET,
    borderRadius: corners.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  roundOnPicture: { backgroundColor: colors.overPicture },
  // The white edge is only seen on what is dark.
  roundOver: { backgroundColor: colors.act, borderWidth: 1.5, borderColor: colors.page },
  roundEdge: { borderWidth: 1.5, borderColor: colors.edge, backgroundColor: colors.page },
});
