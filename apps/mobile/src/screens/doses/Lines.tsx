import { space } from "@familia/tokens";
import { Children, isValidElement, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { colors } from "../../ui";

/** Things below each other in a `Fold`, with a line between them. `Rows` would be a box in a box. */
export function Lines({ children }: { children: ReactNode }) {
  return (
    <View>
      {Children.toArray(children).map((one, at) => (
        <View
          // What was just said about one stays with it if another one goes.
          key={isValidElement(one) ? one.key : at}
          style={[styles.one, at > 0 && styles.under]}
        >
          {one}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  one: { paddingVertical: space.s3 },
  under: { borderTopWidth: 1, borderTopColor: colors.hairline },
});
