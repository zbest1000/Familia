import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { useLocale } from "../../lib/signed-in";
import { colors, Sun, Text } from "../../ui";
import { clockInWords } from "../daily/words";

import type { ReactNode } from "react";

/** Where the day is now, between what was due and what is still to come. */
export function NowLine({
  clock,
  rail = (sun) => sun,
  style,
}: {
  clock: string;
  /** What the sun stands on, such as the upright line of Home. */
  rail?: (sun: ReactNode) => ReactNode;
  style?: ViewStyle;
}) {
  const time = clockInWords(useLocale(), clock);
  return (
    <View
      accessible
      accessibilityLabel={`${t("en", "phone.ui.now")}, ${time}`}
      style={[styles.line, style]}
    >
      {rail(<Sun size={14} />)}
      <Text strong>{t("en", "phone.ui.now")}</Text>
      <Text variant="value">{time}</Text>
      <View style={styles.rule} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", columnGap: space.s3 },
  rule: { flex: 1, height: 1, backgroundColor: colors.hairline },
});
