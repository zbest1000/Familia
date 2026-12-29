import { space } from "@familia/tokens";
import { FONTS, Text } from "@familia/ui-mobile";
import { createContext, useContext, type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";

import { Icon, ICONS } from "./Icon";
import { colors, corners, MIN_TARGET, MOST_WIDE_BUTTON } from "./looks";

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
  /** What it says meanwhile. Without it the words stay. */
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
  const isOff = busy || disabled;
  const color = colorOf(look, isOff);
  const lines = look === "call" ? ICONS.phone : icon;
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
        pressed && pressedOf(look),
        isOff && offOf(look),
        style,
      ]}
    >
      {/* It takes no room, so that the words stay where they are. */}
      {busy ? (
        <View style={styles.beside}>
          <ActivityIndicator size="small" color={color} style={styles.spinner} />
        </View>
      ) : null}
      {lines && !busy ? (
        <Icon lines={lines} color={color} size={look === "call" ? 28 : 20} />
      ) : null}
      <Text
        variant={look === "call" ? "h2" : "body"}
        style={StyleSheet.flatten([
          styles.words,
          { color },
          look === "quiet" && { ...styles.link, borderBottomColor: color },
        ])}
      >
        {busy && busyLabel ? busyLabel : label}
      </Text>
    </Pressable>
  );
}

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
  second: { backgroundColor: colors.page, borderWidth: 1.5, borderColor: colors.edge },
  light: { backgroundColor: colors.page },
  quiet: { paddingHorizontal: 0, borderRadius: 0 },
  compact: { minHeight: MIN_TARGET, alignSelf: "flex-start" },
  words: { flexShrink: 1, fontFamily: FONTS.medium, textAlign: "center" },
  // The line that the typeface itself brings is as thick as a bar.
  link: { fontFamily: FONTS.regular, borderBottomWidth: 1 },
  beside: { width: 0, height: 20, marginRight: -space.s2 },
  spinner: { position: "absolute", right: 4, width: 20, height: 20 },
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
  roundEdge: { borderWidth: 1.5, borderColor: colors.edge, backgroundColor: colors.page },
});
