import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Platform, Pressable, StyleSheet, View } from "react-native";

import { Icon, ICONS } from "../../ui/Icon";
import { colors, corners } from "../../ui/looks";

import type { ReactNode } from "react";

/** One more way to open, in the lower left corner. */
export type PadQuick = { label: string; icon: string; onPress: () => void };
export type Pad = {
  entered: number;
  /** For `Dots`. */
  isQuiet: boolean;
  onDigit: (digit: string) => void;
  onErase: () => void;
  onEraseAll: () => void;
  /** They have to wait, and it looks like it. */
  isOff: boolean;
  /** It checks what they entered. That is so short that the keys keep their looks. */
  isBusy: boolean;
  quick?: PadQuick | undefined;
};

const ROWS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];
/** Any larger, and a digit would touch the edges of its key. */
const LARGEST_DIGIT = 1.6;
const KEY = 64;
const MOST_PAD = 320;

/**
 * The pad of the app itself, so that no keyboard of somebody else sees the digits. A screen reader
 * names the key under the finger. Nothing says a digit again once it is pressed.
 */
export function PinPad({
  onDigit,
  onErase,
  onEraseAll,
  isOff,
  isBusy,
  quick,
}: Omit<Pad, "entered" | "isQuiet">) {
  const digit = (name: string) => (
    <Key key={name} name={name} isOff={isOff} isBusy={isBusy} onPress={() => onDigit(name)}>
      <Text
        variant="display"
        maxFontSizeMultiplier={LARGEST_DIGIT}
        style={isOff ? styles.offDigit : {}}
      >
        {name}
      </Text>
    </Key>
  );
  return (
    <View style={styles.pad}>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map(digit)}
        </View>
      ))}
      <View style={styles.row}>
        {quick ? (
          // Also while they have to wait: a face is no guess.
          <Key bare name={quick.label} isBusy={isBusy} onPress={quick.onPress}>
            <Icon lines={quick.icon} size={28} />
          </Key>
        ) : (
          <View style={styles.place} />
        )}
        {digit("0")}
        <Key
          bare
          name={t("en", "phone.lock.erase")}
          isOff={isOff}
          isBusy={isBusy}
          onPress={onErase}
          onLongPress={onEraseAll}
        >
          <Icon lines={ICONS.erase} size={28} color={isOff ? colors.chevron : colors.text} />
        </Key>
      </View>
    </View>
  );
}

function Key({
  name,
  bare = false,
  isOff = false,
  isBusy,
  onPress,
  onLongPress,
  children,
}: {
  name: string;
  /** Without an edge. */
  bare?: boolean;
  isOff?: boolean;
  isBusy: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  children: ReactNode;
}) {
  const disabled = isOff || isBusy;
  return (
    <View style={[styles.place, styles.shape]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        {...(onLongPress && { onLongPress })}
        android_ripple={{ color: colors.hairline }}
        style={({ pressed }) => [
          styles.key,
          !bare && styles.edge,
          pressed && Platform.OS !== "android" && styles.pressed,
          isOff && !bare && styles.off,
        ]}
      >
        {children}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // In the order that everyone knows, also where words go from right to left.
  pad: { width: "100%", maxWidth: MOST_PAD, alignSelf: "center", gap: space.s2, direction: "ltr" },
  row: { flexDirection: "row", gap: space.s2 },
  place: { flex: 1, minWidth: 72, height: KEY },
  // Around the key and not on it: a view doesn't cut off its own ripple on Android, which would be a
  // square behind the round key.
  shape: { borderRadius: corners.pill, overflow: "hidden" },
  key: {
    height: KEY,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: corners.pill,
  },
  edge: { borderWidth: 1, borderColor: colors.edge, backgroundColor: colors.page },
  pressed: { backgroundColor: colors.soft },
  off: { borderColor: colors.off, backgroundColor: colors.off },
  offDigit: { color: colors.offText },
});
