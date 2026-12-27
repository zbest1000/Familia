import { t } from "@familia/copy";
import { color, radius, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { Pressable, ScrollView, StyleSheet } from "react-native";

import { openWebsite } from "../lib/website";

export function FamilyScreen() {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={styles.container}
    >
      <Text variant="h1">{t("en", "nav.family")}</Text>

      <Card style={{ marginTop: space.s5 }}>
        <Text emphasis="secondary">{t("en", "family.onPhone")}</Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => void openWebsite("/family")}
          style={styles.primary}
        >
          <Text style={styles.primaryText}>{t("en", "phone.openWebsite")}</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.s4 },
  primary: {
    marginTop: space.s4,
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: space.s3,
    borderRadius: radius.md,
    backgroundColor: color.light.textPrimary,
  },
  primaryText: { color: "white" },
});
