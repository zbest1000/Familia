// The quick way: Face ID, Touch ID, or the fingerprint or face of an Android phone. What opens the app
// is not that the phone says yes, but a secret that it gives only after a face or a finger that was
// saved when the quick way was turned on. See section 3.4 of
// docs/superpowers/specs/2027-01-01-app-lock-design.md.

import { t } from "@familia/copy";
import { bytesToHex } from "@noble/hashes/utils";
import { CryptoDigestAlgorithm, digestStringAsync, getRandomBytes } from "expo-crypto";
import { AuthenticationType, supportedAuthenticationTypesAsync } from "expo-local-authentication";
import { canUseBiometricAuthentication } from "expo-secure-store";
import { Platform } from "react-native";

import { errand } from "./away";
import { readQuickSecret, removeQuickSecret, writeQuickSecret } from "./kept";

/** Android only says what it could have, and not what is set up. So there both are named. */
export type QuickName = "faceId" | "touchId" | "android";
/** "no": still locked, for whatever reason. "changed": other faces or fingers are saved now. */
export type QuickAnswer = "yes" | "no" | "changed";

/** What the phone has and lets this app use now, or null. Ask anew each time that a page needs it. */
export async function canQuick(): Promise<QuickName | null> {
  try {
    if (!canUseBiometricAuthentication()) return null;
    if (Platform.OS !== "ios") return "android";
    const kinds = await supportedAuthenticationTypesAsync();
    return kinds.includes(AuthenticationType.FACIAL_RECOGNITION) ? "faceId" : "touchId";
  } catch {
    return null;
  }
}

const SECRET_BYTES = 32;
const shaOf = (secret: string): Promise<string> =>
  digestStringAsync(CryptoDigestAlgorithm.SHA256, secret);
const prompt = () => t("en", "phone.lock.prompt");

/** Makes the secret, and gives its SHA-256. Fails if the person or the phone didn't agree. */
export const makeQuick = (): Promise<string> =>
  errand(async () => {
    const secret = bytesToHex(getRandomBytes(SECRET_BYTES));
    try {
      // First, or an iPhone would write over the old one, and ask for that.
      await removeQuickSecret();
      await writeQuickSecret(secret, prompt());
      // Android has asked by now. An iPhone hasn't, so there they see here that it works.
      if (Platform.OS === "ios" && (await readQuickSecret(prompt())) !== secret) {
        throw new Error("not the secret");
      }
      return await shaOf(secret);
    } catch (err) {
      await removeQuickSecret().catch(() => undefined);
      throw err;
    }
  });

/** The question of the phone. Never fails. `sha`: what belongs to the right secret. */
export const askQuick = (sha: string): Promise<QuickAnswer> =>
  errand(async () => {
    try {
      const secret = await readQuickSecret(prompt());
      return secret !== null && (await shaOf(secret)) === sha ? "yes" : "changed";
    } catch {
      return "no";
    }
  });

export const removeQuick = (): Promise<void> => removeQuickSecret();
