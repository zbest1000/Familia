import { t } from "@familia/copy";
import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { keepNumber } from "../lib/one-line";

import { Button, LARGE_FOR_NUMBERS } from "./Button";
import { ICONS } from "./Icon";
import { useLargeText } from "./phone";

/** How wide one sign of a phone number is, a little more than measured. */
const SIGN = 8.2;
/** What a page and a card leave free at their sides. */
const SIDES = 4 * space.s4 + 2;

/** Only the number, on one line if it has room in one. */
export function PhoneNumber({ phone }: { phone: string }) {
  const { width, fontScale } = useWindowDimensions();
  return <Text>{keepNumber(phone, phone.length * SIGN * fontScale <= width - SIDES)}</Text>;
}

/**
 * The button that calls someone. With very large text the number has a line of its own above it, so
 * that it isn't torn apart.
 */
export function CallPhone({ phone, onPress }: { phone: string; onPress: () => void }) {
  const isLarge = useLargeText(LARGE_FOR_NUMBERS);
  const call = t("en", "phone.rec.call", { phone });
  return (
    <View style={styles.all}>
      {isLarge ? <PhoneNumber phone={phone} /> : null}
      <Button
        look="second"
        role="link"
        icon={ICONS.phone}
        label={isLarge ? t("en", "phone.rec.callAlone") : call}
        accessibilityLabel={call}
        onPress={onPress}
      />
    </View>
  );
}

const styles = StyleSheet.create({ all: { gap: space.s2, maxWidth: "100%" } });
