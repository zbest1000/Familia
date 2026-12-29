import { space } from "@familia/tokens";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { Icon, ICONS, Text } from "../../ui";
import { MIN_TARGET } from "../../ui/looks";

/** Something that is there, and that nobody has to read: its title opens it and closes it. */
export function Fold({
  title,
  startsOpen = false,
  children,
}: {
  title: string;
  startsOpen?: boolean;
  children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(startsOpen);
  return (
    <View style={styles.all}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setOpen(!isOpen)}
        style={styles.title}
      >
        <Text style={styles.words}>{title}</Text>
        <View style={isOpen ? styles.down : undefined}>
          <Icon lines={ICONS.goOn} />
        </View>
      </Pressable>
      {isOpen ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: space.s3 },
  title: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    minHeight: MIN_TARGET,
  },
  words: { flexShrink: 1, fontSize: 18, lineHeight: 25, fontWeight: "500" },
  down: { transform: [{ rotate: "90deg" }] },
});
