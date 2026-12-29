import { ink, space } from "@familia/tokens";
import { StyleSheet, Pressable, View } from "react-native";

import { Text } from "../../../ui";
import { MIN_TARGET } from "../../../ui/looks";

/** Something that is on or off at once, without saving. As on the website. */
export function Switch({
  label,
  about,
  isOn,
  busy,
  onChange,
}: {
  label: string;
  /** What it means to turn it on. */
  about: string;
  isOn: boolean;
  busy: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <View>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityHint={about}
        accessibilityState={{ checked: isOn, busy, disabled: busy }}
        disabled={busy}
        onPress={() => onChange(!isOn)}
        style={[styles.row, busy && styles.busy]}
      >
        <Text style={styles.label}>{label}</Text>
        <View style={[styles.track, isOn && styles.trackOn]}>
          <View style={[styles.knob, isOn && styles.knobOn]} />
        </View>
      </Pressable>
      <Text variant="bodySmall" emphasis="secondary">
        {about}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  busy: { opacity: 0.5 },
  label: { fontWeight: "500", flexShrink: 1 },
  track: {
    width: 48,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ink[500],
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "flex-start",
    paddingHorizontal: 3,
  },
  trackOn: { alignItems: "flex-end", backgroundColor: ink[900], borderColor: ink[900] },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: ink[500] },
  knobOn: { backgroundColor: "#FFFFFF" },
});
