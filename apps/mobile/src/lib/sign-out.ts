import { t } from "@familia/copy";
import { Alert } from "react-native";

import { signOut } from "./api";

/** For a "Sign out" button. */
export async function signOutAndTell(): Promise<void> {
  if (await signOut()) return;
  // Over the sign-in screen, which is there by now.
  Alert.alert(t("en", "action.signOut"), t("en", "auth.signedOutHereOnly"));
}
