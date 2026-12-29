import { t, type CopyKey } from "@familia/copy";
import { space } from "@familia/tokens";
import { StyleSheet, View } from "react-native";

import { Text } from "../ui";

/** One thing that is known, with its name above it. `more` is said below it, smaller. */
export function Known({ name, value, more }: { name: CopyKey; value: string; more?: string }) {
  const label = t("en", name);
  return (
    // Read as one, so that nobody has to guess which name belongs to which answer.
    <View accessible accessibilityLabel={[label, value, more].filter(Boolean).join(", ")}>
      <Text variant="bodySmall" emphasis="secondary">
        {label}
      </Text>
      <Text>{value}</Text>
      {more ? (
        <Text variant="bodySmall" emphasis="secondary">
          {more}
        </Text>
      ) : null}
    </View>
  );
}

export const knownStyles = StyleSheet.create({ list: { gap: space.s3 } });
