// What the phone app leaves to the website, and to the browser and the email app.

import { t } from "@familia/copy";
import Constants from "expo-constants";
import { Linking } from "react-native";

import { reachable } from "./address";
import { notice } from "./notice";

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
 * The pages that the app opens, and why they are not in it: signing up and finishing an account, which the
 * API lets only browsers do, agreeing again, connecting a health system, which sends people back to the
 * website, and the PDF for a doctor on a phone that can't share files. A list and not any text, so that
 * nothing about a person, such as the ID of a record, gets into an address.
 */
export const WEBSITE_PAGES = [
  "/signup",
  "/setup/account",
  "/home",
  "/records/connect",
  "/packet",
] as const;
export type WebsitePage = (typeof WEBSITE_PAGES)[number];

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
