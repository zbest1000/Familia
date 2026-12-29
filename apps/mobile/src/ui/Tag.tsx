import { space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { StyleSheet, View } from "react-native";

import { corners, tagColors } from "./looks";

export type TagLook = keyof typeof tagColors;

/**
 * One or two words about something, such as "Taken". `severe` is only for how severe an allergy
 * is. Nothing here says that a value is good or bad.
 */
export function Tag({ text, look = "quiet" }: { text: string; look?: TagLook }) {
  // eslint-disable-next-line security/detect-object-injection -- one of our own names
  const { ground, text: color } = tagColors[look];
  return (
    <View style={[styles.tag, { backgroundColor: ground }]}>
      <Text variant="label" style={{ color }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    minHeight: 26,
    maxWidth: "100%",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: space.s3 - 2,
    paddingVertical: space.s1,
    borderRadius: corners.pill,
  },
});
