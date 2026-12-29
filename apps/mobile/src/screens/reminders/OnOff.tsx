import { ink, space, touch } from "@familia/tokens";
import { Pressable, StyleSheet, View } from "react-native";

import { Text } from "../../ui";

/** A switch with its name. The whole row can be pressed. */
export function OnOff({
  label,
  name,
  isOn,
  busy,
  onChange,
}: {
  label: string;
  /** What a screen reader says, as several on a screen are alike. It begins with `label`. */
  name: string;
  isOn: boolean;
  busy: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={name}
      accessibilityState={{ checked: isOn, disabled: busy, busy }}
      disabled={busy}
      onPress={() => onChange(!isOn)}
      style={[styles.row, busy && styles.busy]}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.track, isOn && styles.trackOn]}>
        <View style={[styles.knob, isOn && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    minHeight: touch.minMobile,
  },
  busy: { opacity: 0.5 },
  label: { flexShrink: 1, fontWeight: "500" },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ink[500],
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  trackOn: { backgroundColor: ink[900], borderColor: ink[900], alignItems: "flex-end" },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: ink[500] },
  knobOn: { backgroundColor: "#FFFFFF" },
});
