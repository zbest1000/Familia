import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { PIN_LENGTH } from "../../lib/lock/pin";
import { colors, corners } from "../../ui/looks";

const ALL = Array.from({ length: PIN_LENGTH }, (_, at) => at);

/**
 * How many digits are entered, and never which. Android says it by itself when it changes. `isQuiet`: not
 * now, as they were emptied after an answer, and that is what people have to hear.
 */
export function Dots({ entered, isQuiet }: { entered: number; isQuiet: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={t("en", "phone.lock.entered", { count: entered })}
      accessibilityLiveRegion={isQuiet ? "none" : "polite"}
      style={styles.dots}
    >
      {ALL.map((at) => (
        <View key={at} style={[styles.dot, at < entered && styles.full]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dots: { flexDirection: "row", justifyContent: "center", gap: space.s4, paddingVertical: 1 },
  dot: {
    width: 14,
    height: 14,
    borderRadius: corners.pill,
    borderWidth: 1.5,
    borderColor: colors.edge,
  },
  full: { backgroundColor: colors.text, borderColor: colors.text },
});
