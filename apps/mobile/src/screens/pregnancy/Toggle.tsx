import { ink, space } from "@familia/tokens";
import { Pressable, StyleSheet } from "react-native";

import { Text } from "../../ui";
import { looks, MIN_TARGET } from "../../ui/looks";

/** One thing that is chosen or not. A second tap takes it back. */
export function Toggle({
  label,
  accessibilityLabel = label,
  accessibilityHint,
  isOn,
  disabled = false,
  onPress,
}: {
  label: string;
  /** More than the label, if there are several alike. Begin with the label. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  isOn: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: isOn, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.chip, isOn ? styles.on : styles.off, disabled && styles.disabled]}
    >
      <Text style={isOn ? looks.light : undefined}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    minHeight: MIN_TARGET,
    maxWidth: "100%",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
    borderRadius: 24,
    borderWidth: 1,
  },
  on: { backgroundColor: ink[900], borderColor: ink[900] },
  off: { backgroundColor: "#FFFFFF", borderColor: ink[400] },
  disabled: { opacity: 0.5 },
});
