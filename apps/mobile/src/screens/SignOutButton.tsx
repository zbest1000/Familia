import { t } from "@familia/copy";
import { useState } from "react";
import { Alert } from "react-native";

import { signOut } from "../lib/api";
import { Button } from "../ui/Button";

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
    <Button
      look="second"
      busy={busy}
      busyLabel={t("en", "phone.signingOut")}
      label={t("en", "action.signOut")}
      onPress={() => void onPress()}
    />
  );
}
