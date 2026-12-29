import { t } from "@familia/copy";
import { Alert, Linking } from "react-native";

/**
 * Opens the phone's own page for a call, with the number in it. The person presses the green
 * button there, so nothing is called by itself, and the app needs no permission to make calls.
 */
export async function callNumber(number: string): Promise<void> {
  try {
    await Linking.openURL(`tel:${number}`);
  } catch {
    // A tablet, for example. They can still read the number and use another phone.
    Alert.alert(t("en", "phone.call.failed"), t("en", "phone.call.number", { number }));
  }
}
