import { createHash, randomBytes } from "node:crypto";

import { APP_NAME, t } from "@familia/copy";

import { iconOf } from "./icon";
import { detachedSignature } from "./signature";
import { zipOf } from "./zip";

import type { WalletCard } from "./card";
import type { AppleWallet } from "./wallet-settings";

const ICONS = {
  "icon.png": iconOf(29),
  "icon@2x.png": iconOf(58),
  "icon@3x.png": iconOf(87),
};

/** A card for Apple Wallet: a .pkpass file, made and signed here. Apple is asked nothing. */
export function applePass(
  { url, firstName }: WalletCard,
  settings: AppleWallet,
  { at }: { at: Date },
): Buffer {
  const what = t("en", "wallet.card.title");
  const pass = {
    formatVersion: 1,
    passTypeIdentifier: settings.passTypeId,
    teamIdentifier: settings.teamId,
    // Random, so that it says nothing about whose card it is.
    serialNumber: randomBytes(16).toString("hex"),
    organizationName: APP_NAME,
    description: what,
    logoText: APP_NAME,
    foregroundColor: "rgb(255, 255, 255)",
    backgroundColor: "rgb(15, 23, 42)",
    sharingProhibited: true,
    barcodes: [{ format: "PKBarcodeFormatQR", message: url, messageEncoding: "iso-8859-1" }],
    generic: {
      primaryFields: [{ key: "what", value: what }],
      ...(firstName ? { secondaryFields: [{ key: "name", value: firstName }] } : {}),
      backFields: [{ key: "link", value: url }],
    },
  };
  const files = { "pass.json": Buffer.from(JSON.stringify(pass)), ...ICONS };
  // Apple's format wants SHA-1 in this list. The signature over the list uses SHA-256.
  const hashes = Object.entries(files).map(([name, content]) => [
    name,
    // nosemgrep -- not for safety: the format has no other hash here
    createHash("sha1").update(content).digest("hex"),
  ]);
  const manifest = Buffer.from(JSON.stringify(Object.fromEntries(hashes)));
  const signature = detachedSignature(manifest, settings, at);
  return zipOf({ ...files, "manifest.json": manifest, signature });
}
