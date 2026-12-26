import { t } from "@familia/copy";
import { color, space } from "@familia/tokens";
import { Card, Text } from "@familia/ui-mobile";
import { ScrollView, StyleSheet } from "react-native";

export function InsightsScreen() {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={styles.container}
    >
      <Text variant="h1">Insights</Text>

      <Card style={{ marginTop: space.s5 }}>
        <Text emphasis="secondary">{t("en", "insights.notAvailable")}</Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.s4 },
});
