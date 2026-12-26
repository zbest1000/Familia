import { t } from "@familia/copy";
import { color, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { ScrollView, StyleSheet } from "react-native";

export function SettingsScreen() {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={styles.container}
    >
      <Text variant="h1">{t("en", "settings.title")}</Text>
      <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
        {t("en", "settings.intro")}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.s4 },
});
