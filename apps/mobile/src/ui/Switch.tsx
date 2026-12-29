import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch as PhoneSwitch,
  View,
} from "react-native";

import { colors, MIN_TARGET } from "./looks";

/**
 * The switch of the phone, with what it turns on beside it. All of it can be pressed. In a `Row`,
 * as its `beside`, it `hidesLabel`, because the row says it.
 */
export function Switch({
  label,
  accessibilityLabel,
  note,
  isOn,
  onChange,
  busy = false,
  disabled = false,
  hidesLabel = false,
}: {
  /** The name of the thing, and not "On". */
  label: string;
  accessibilityLabel?: string;
  note?: string | undefined;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  busy?: boolean;
  disabled?: boolean;
  hidesLabel?: boolean;
}) {
  const isOff = busy || disabled;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={note}
      accessibilityState={{ checked: isOn, disabled: isOff, busy }}
      disabled={isOff}
      onPress={() => onChange(!isOn)}
      style={[styles.all, hidesLabel && styles.alone]}
    >
      {hidesLabel ? null : (
        <View style={styles.words}>
          <Text>{label}</Text>
          {note ? (
            <Text variant="bodySmall" emphasis="secondary">
              {note}
            </Text>
          ) : null}
        </View>
      )}
      {busy ? <ActivityIndicator size="small" color={colors.text} /> : null}
      {/* A press goes to what is around it, so there is one thing to press and to hear. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PhoneSwitch
          value={isOn}
          disabled={isOff}
          trackColor={{ false: colors.edge, true: colors.act }}
          thumbColor={colors.page}
          ios_backgroundColor={colors.edge}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  all: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s3,
    minHeight: MIN_TARGET,
    paddingVertical: space.s1,
  },
  alone: { minWidth: MIN_TARGET, justifyContent: "center" },
  words: { flex: 1 },
});
