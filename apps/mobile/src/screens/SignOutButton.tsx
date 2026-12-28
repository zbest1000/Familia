import { t } from "@familia/copy";
import { Text } from "@familia/ui-mobile";
import { useState } from "react";
import { Alert, Pressable, StyleSheet } from "react-native";

import { signOut } from "../lib/api";

/** It can take a few seconds, until the API knows. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function onPress() {
    setBusy(true);
    const told = await signOut();
    setBusy(false);
    // Over the sign-in screen, which is there by now.
    if (!told) Alert.alert(t("en", "action.signOut"), t("en", "auth.signedOutHereOnly"));
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={() => void onPress()}
      style={styles.button}
    >
      <Text emphasis="secondary" style={styles.words}>
        {t("en", busy ? "phone.signingOut" : "action.signOut")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The least size that is easy to press.
  button: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  words: { textDecorationLine: "underline" },
});
