import { randomBytes, sign } from "node:crypto";

import { APP_NAME, t } from "@familia/copy";

import type { WalletCard } from "./card";
import type { GoogleWallet } from "./wallet-settings";

const SAVE = "https://pay.google.com/gp/v/save/";

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const text = (value: string) => ({ defaultValue: { language: "en", value } });

/**
 * A link that puts the card into Google Wallet. All of the card is in the link, signed, so our
 * server asks Google nothing. Google gets it when the person opens the link, and only then.
 */
export function googleSaveLink(
  { url, firstName }: WalletCard,
  { issuerId, email, key }: GoogleWallet,
  { origin, at }: { origin: string; at: Date },
): string {
  const what = t("en", "wallet.card.title");
  const classId = `${issuerId}.emergency`;
  const card = {
    // Random, so that it says nothing about whose card it is.
    id: `${issuerId}.${randomBytes(16).toString("hex")}`,
    classId,
    cardTitle: text(APP_NAME),
    header: text(firstName ?? what),
    ...(firstName ? { subheader: text(what) } : {}),
    hexBackgroundColor: "#0f172a",
    barcode: { type: "QR_CODE", value: url },
    linksModuleData: { uris: [{ uri: url, description: what }] },
  };
  const claims = {
    iss: email,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(at.getTime() / 1000),
    origins: [origin],
    // Google makes the class when the first card of it is saved.
    payload: { genericClasses: [{ id: classId }], genericObjects: [card] },
  };
  const signed = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded(claims)}`;
  return `${SAVE}${signed}.${sign("sha256", Buffer.from(signed), key).toString("base64url")}`;
}
