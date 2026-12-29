import { motion, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Switch as PhoneSwitch,
  View,
} from "react-native";

import { colors, corners, MIN_TARGET } from "./looks";
import { useMove, useSignScale } from "./phone";

/**
 * A switch, with what it turns on beside it. All of it can be pressed. In a `Row`,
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
        {Platform.OS === "ios" ? (
          <PhoneSwitch
            value={isOn}
            disabled={isOff}
            trackColor={{ false: colors.edge, true: colors.act }}
            thumbColor={colors.page}
            ios_backgroundColor={colors.edge}
          />
        ) : (
          <Drawn {...{ isOn, isOff }} />
        )}
      </View>
    </Pressable>
  );
}

/**
 * For Android, whose own one in React Native is a small track with a pale knob that hangs over its
 * end: when it is off, it can hardly be seen on white. This one is the same shape as on an iPhone,
 * and off it is an outline.
 */
function Drawn({ isOn, isOff }: { isOn: boolean; isOff: boolean }) {
  const scale = useSignScale();
  const moved = useMove(isOn, motion.default.duration);
  const [wide, high] = [WIDE * scale, HIGH * scale];
  const knob = high - 2 * AROUND_KNOB;
  return (
    <View
      style={[
        styles.track,
        { width: wide, height: high },
        isOn && styles.trackOn,
        isOff && (isOn ? styles.trackOnCant : styles.trackCant),
      ]}
    >
      <Animated.View
        style={[
          styles.knob,
          { width: knob, height: knob },
          isOn ? styles.knobOn : isOff && styles.knobCant,
          {
            transform: [
              {
                translateX: moved.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, wide - high],
                }),
              },
            ],
          },
        ]}
      />
    </View>
  );
}

const WIDE = 52;
const HIGH = 32;
const EDGE = 2;
/** From the outer edge of the track. */
const AROUND_KNOB = 6;

const styles = StyleSheet.create({
  track: {
    justifyContent: "center",
    paddingLeft: AROUND_KNOB - EDGE,
    borderRadius: corners.pill,
    borderWidth: EDGE,
    borderColor: colors.edge,
    backgroundColor: colors.page,
  },
  trackOn: { borderColor: colors.act, backgroundColor: colors.act },
  trackCant: { borderColor: colors.chevron, backgroundColor: colors.soft },
  trackOnCant: { borderColor: colors.chevron, backgroundColor: colors.chevron },
  knob: { borderRadius: corners.pill, backgroundColor: colors.edge },
  knobOn: { backgroundColor: colors.page },
  knobCant: { backgroundColor: colors.chevron },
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
