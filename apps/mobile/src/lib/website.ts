// What the phone app leaves to the website, and to the browser and the email app.

import { t } from "@familia/copy";
import Constants from "expo-constants";
import { Linking } from "react-native";

import { reachable } from "./address";
import { notice } from "./notice";

import type { RecordKind } from "@familia/domain";

const extra = Constants.expoConfig?.extra as
  | { webBaseUrl?: string; supportEmail?: string }
  | undefined;

const ADDRESS = (extra?.webBaseUrl ?? "http://localhost:3001").replace(/\/$/, "");
const WEBSITE = reachable(ADDRESS);
/**
 * What a link of ours begins with. Two only in development, where an Android emulator has another
 * name for the computer that the website runs on.
 */
export const OUR_ORIGINS: readonly string[] = [...new Set([ADDRESS, WEBSITE])].map(
  (address) => new URL(address).origin,
);
export const SUPPORT_EMAIL = extra?.supportEmail ?? "";

/**
 * The pages that the app opens. A list and not any text, so that nothing about a person, such as
 * the ID of a record, gets into an address.
 */
export type WebsitePage =
  | "/signup"
  | "/setup/account"
  | "/setup/guardian"
  | "/home"
  | "/family"
  | "/family/sharing"
  | "/family/shared"
  | "/inbox"
  | "/checkin"
  | "/cycle"
  | "/packet"
  | "/audit"
  | `/me/${"profile" | "health" | "checkups" | "weeks" | "emergency" | "reminders" | "doctor" | "guardian" | "privacy" | "security" | "sessions"}`
  | `/records/${RecordKind | "documents" | "measurements" | "check-ins" | "care-team" | "insurance" | "timeline" | "doses" | "connect"}`
  | `/records/${RecordKind | "measurements" | "insurance"}/new`;

/** Opens a page in the browser. Nothing about the person goes into the address. */
export function openWebsite(page: WebsitePage): Promise<void> {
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
    notice.show(t("en", "phone.notOpened"), otherwise);
  }
}
