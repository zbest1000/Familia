import { ink, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { ActivityIndicator, Pressable, StyleSheet, type ViewStyle } from "react-native";

import { looks, MIN_TARGET } from "./looks";

type Props = {
  label: string;
  onPress: () => void;
  /** `main` goes on, `second` stands beside it, `light` is for a dark ground, `quiet` is a link. */
  look?: "main" | "second" | "light" | "quiet";
  /** It works on it. Then it can't be pressed. */
  busy?: boolean;
  /** What it says meanwhile. Without it there is a spinner, and the name stays. */
  busyLabel?: string;
  disabled?: boolean;
  /** `link` for what opens something outside of the app. */
  role?: "button" | "link";
  /** More than the label, for a screen reader, such as "Remove Ibuprofen". Begin with the label. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: ViewStyle;
};

export function Button({
  label,
  onPress,
  look = "main",
  busy = false,
  busyLabel,
  disabled = false,
  role = "button",
  accessibilityLabel,
  accessibilityHint,
  style,
}: Props) {
  const isOff = busy || disabled;
  const isDark = look === "main";
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? (busy ? (busyLabel ?? label) : label)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy, disabled: isOff }}
      disabled={isOff}
      onPress={onPress}
      android_ripple={{ color: isDark ? ink[700] : ink[200] }}
      style={({ pressed }) => [
        styles.button,
        // eslint-disable-next-line security/detect-object-injection -- one of our own names
        styles[look],
        pressed && styles.pressed,
        isOff && styles.off,
        style,
      ]}
    >
      {busy && !busyLabel ? (
        <ActivityIndicator color={isDark ? "#FFFFFF" : ink[900]} />
      ) : (
        <Text
          style={StyleSheet.flatten([
            styles.words,
            isDark && looks.light,
            look === "quiet" && styles.link,
          ])}
        >
          {busy && busyLabel ? busyLabel : label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: MIN_TARGET,
    minWidth: MIN_TARGET,
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: space.s5,
    paddingVertical: space.s2,
    borderRadius: 24,
    // So that the ripple of Android stays inside the corners.
    overflow: "hidden",
  },
  main: { backgroundColor: ink[900] },
  second: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: ink[400] },
  light: { backgroundColor: "#FFFFFF" },
  quiet: { paddingHorizontal: 0, borderRadius: 0 },
  pressed: { opacity: 0.8 },
  off: { opacity: 0.5 },
  words: { color: ink[900], fontWeight: "500", textAlign: "center" },
  link: { fontWeight: "400", textDecorationLine: "underline" },
});
