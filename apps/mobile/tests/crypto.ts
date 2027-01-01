import { createHash } from "node:crypto";

let made = 0;

/** Another one each time, and never a real one. */
export const randomUUID = () => `00000000-0000-4000-8000-${String(++made).padStart(12, "0")}`;

export const CryptoDigestAlgorithm = { SHA256: "SHA-256" };
export const digestStringAsync = async (_algorithm: string, text: string): Promise<string> =>
  createHash("sha256").update(text).digest("hex");
