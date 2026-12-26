// Field encryption: AES-256-GCM over a single text value.
//
// Stored format: v1.<keyId>.<iv>.<tag>.<data>, the last three in base64url.
// Keys come from FIELD_KEYS: comma-separated `keyId:base64key`, 32-byte keys.
// The first key encrypts; every listed key can decrypt.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
// Excludes the separators used in FIELD_KEYS and in the stored format.
const KEY_ID = /^[A-Za-z0-9_-]+$/;

interface FieldKey {
  id: string;
  key: Buffer;
}

/** Throws if FIELD_KEYS is missing or malformed. For checking it at startup. */
export function assertFieldKeys(): void {
  readKeys();
}

/**
 * Encrypts `plain`. `context` says where the value belongs (for example the
 * column and owner), so a value copied to another place will not decrypt.
 */
export function encryptField(plain: string, context: string): string {
  requireContext(context);
  const [current] = readKeys();
  const plainBytes = Buffer.from(plain, "utf8");
  if (plainBytes.toString("utf8") !== plain) {
    throw new Error("Could not encrypt field: text is not valid Unicode");
  }

  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, current.key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(associatedData(current.id, context));
  const data = Buffer.concat([cipher.update(plainBytes), cipher.final()]);

  const encoded = [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url"));
  return [VERSION, current.id, ...encoded].join(".");
}

/**
 * Reverses `encryptField`. Any value that cannot be decrypted gives the same
 * error, so callers cannot tell tampering, wrong context and wrong key apart.
 */
export function decryptField(value: string, context: string): string {
  requireContext(context);
  const keys = readKeys();
  const plain = tryDecrypt(value, context, keys);
  if (plain === null) throw new Error("Could not decrypt field");
  return plain;
}

function tryDecrypt(value: string, context: string, keys: FieldKey[]): string | null {
  const [version, keyId, ivText, tagText, dataText, ...extra] = value.split(".");
  if (version !== VERSION || dataText === undefined || extra.length > 0) return null;

  const key = keys.find(({ id }) => id === keyId);
  const iv = decodeExact(ivText, "base64url");
  const tag = decodeExact(tagText, "base64url");
  const data = decodeExact(dataText, "base64url");
  if (!key || !data || iv?.length !== IV_BYTES || tag?.length !== TAG_BYTES) return null;

  const decipher = createDecipheriv(ALGORITHM, key.key, iv, { authTagLength: TAG_BYTES });
  decipher.setAAD(associatedData(key.id, context));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Without a context, a value would decrypt wherever someone copies it. */
function requireContext(context: unknown): void {
  if (typeof context !== "string" || !context.trim()) {
    throw new Error("A context is required: say which column and owner");
  }
}

/** JSON keeps the parts distinct whatever characters `context` contains. */
function associatedData(keyId: string, context: string): Buffer {
  return Buffer.from(JSON.stringify([VERSION, keyId, context]), "utf8");
}

/** Node skips invalid characters when decoding; this returns null instead. */
function decodeExact(text: string | undefined, encoding: "base64" | "base64url"): Buffer | null {
  if (text === undefined) return null;
  const bytes = Buffer.from(text, encoding);
  return bytes.toString(encoding) === text ? bytes : null;
}

/** Errors give an entry's position, never its text, which may hold a key. */
function readKeys(): [FieldKey, ...FieldKey[]] {
  const setting = process.env.FIELD_KEYS;
  if (!setting) throw new Error("FIELD_KEYS is not set");

  const [first = "", ...rest] = setting.split(",");
  const keys: [FieldKey, ...FieldKey[]] = [parseKey(first, 1)];
  rest.forEach((entry, index) => {
    const position = index + 2;
    const parsed = parseKey(entry, position);
    if (keys.some(({ id }) => id === parsed.id)) {
      throw new Error(`FIELD_KEYS entry ${position} repeats a key id`);
    }
    keys.push(parsed);
  });
  return keys;
}

function parseKey(entry: string, position: number): FieldKey {
  const [id = "", keyText, ...extra] = entry.split(":");
  const key = decodeExact(keyText, "base64");
  if (!KEY_ID.test(id) || key?.length !== KEY_BYTES || extra.length > 0) {
    throw new Error(
      `FIELD_KEYS entry ${position} is malformed: expected keyId:base64key, with a key id of ` +
        `letters, digits, "-" or "_" and a ${KEY_BYTES}-byte key`,
    );
  }
  return { id, key };
}
