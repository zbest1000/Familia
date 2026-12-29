// What the phone app leaves to the website, and to the browser and the email app.

import { t } from "@familia/copy";
import Constants from "expo-constants";
import { Alert, Linking } from "react-native";

const extra = Constants.expoConfig?.extra as
  | { webBaseUrl?: string; supportEmail?: string }
  | undefined;

const WEBSITE = (extra?.webBaseUrl ?? "http://localhost:3001").replace(/\/$/, "");
export const SUPPORT_EMAIL = extra?.supportEmail ?? "";

type Page = "/signup" | "/setup/account" | "/setup/guardian" | "/home" | "/family";

/** Opens a page in the browser. Nothing about the person goes into the address. */
export function openWebsite(page: Page): Promise<void> {
  const address = `${WEBSITE}${page}`;
  return open(address, t("en", "phone.noBrowser", { address }));
}

export function writeToSupport(): Promise<void> {
  const email = SUPPORT_EMAIL;
  return open(`mailto:${email}`, t("en", "phone.noEmailApp", { email }));
}

async function open(address: string, otherwise: string): Promise<void> {
  try {
    await Linking.openURL(address);
  } catch {
    Alert.alert(t("en", "phone.notOpened"), otherwise);
  }
}
