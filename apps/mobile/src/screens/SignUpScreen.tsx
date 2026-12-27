import { t } from "@familia/copy";
import { color, space } from "@familia/tokens";
import { Text } from "@familia/ui-mobile";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

type Props = {
  onSwitchToSignIn: () => void;
};

/** Accounts are made on the website. */
export function SignUpScreen({ onSwitchToSignIn }: Props) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: color.light.surface0 }}
      contentContainerStyle={styles.container}
    >
      <Text variant="h1">{t("en", "signup.title")}</Text>
      <Text emphasis="secondary" style={{ marginTop: space.s2 }}>
        {t("en", "promise.line1")} {t("en", "promise.line2")}
      </Text>
      <Text style={{ marginTop: space.s5 }}>{t("en", "signup.onWebsite")}</Text>
      <View style={{ marginTop: space.s6, alignItems: "center" }}>
        <Pressable accessibilityRole="button" onPress={onSwitchToSignIn}>
          <Text emphasis="secondary" style={{ textDecorationLine: "underline" }}>
            Already have an account? Sign in
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: space.s4, paddingTop: space.s9 },
});
