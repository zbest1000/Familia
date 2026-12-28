// Settings that more than one server reads, so that all of them read them alike.

import { CountryCode } from "./country.js";
import { EmailAddress } from "./sign-in.js";

/**
 * Whether family features exist, from FAMILY_ENABLED. On unless it is set to 0.
 * The API, the web server and the notifier each read it when they start. Anything
 * unclear is an error, because a wrong guess would show or hide them.
 */
export function familyEnabled(value: string | undefined): boolean {
  if (value === undefined || ["", "1", "true"].includes(value)) return true;
  if (["0", "false"].includes(value)) return false;
  throw new Error("Refusing to start: FAMILY_ENABLED must be 1 or 0");
}

/**
 * Whether this is a test version, from TESTERS_ONLY. Off unless it is set to 1. Anyone can
 * then sign up and use their own data. The servers start with draft legal texts, and every
 * page of the website says that it is a test version.
 */
export function testersOnly(value: string | undefined): boolean {
  if (value === undefined || ["", "0", "false"].includes(value)) return false;
  if (["1", "true"].includes(value)) return true;
  throw new Error("Refusing to start: TESTERS_ONLY must be 1 or 0");
}

/** The countries where people can sign up, from OPEN_COUNTRIES, such as "US,DE". */
export function openCountries(value: string | undefined): CountryCode[] {
  const codes = (value || "US").split(",").map((code) => CountryCode.safeParse(code.trim()));
  return codes.map(({ data }) => {
    if (data) return data;
    throw new Error("Refusing to start: OPEN_COUNTRIES must list country codes, such as US,DE");
  });
}

/** Where people write for help, from SUPPORT_EMAIL. */
export function supportEmail(value: string | undefined): EmailAddress {
  const { data } = EmailAddress.safeParse(value);
  if (data) return data;
  throw new Error("Refusing to start: SUPPORT_EMAIL must be the address that people can write to");
}
