import { randomBytes } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { assertFieldKeys, decryptField, encryptField } from "../src/index.js";

const KEY_A = randomBytes(32).toString("base64");
const KEY_B = randomBytes(32).toString("base64");
const CONTEXT = "TotpCredential.secretEnc:user-1";
const PLAIN = "synthetic-secret";

const CANNOT_DECRYPT = "Could not decrypt field";

type Part = "version" | "keyId" | "iv" | "tag" | "data";
const PARTS: Part[] = ["version", "keyId", "iv", "tag", "data"];

function replacePart(value: string, part: Part, change: (old: string) => string): string {
  const segments = value.split(".");
  const index = PARTS.indexOf(part);
  segments[index] = change(segments[index] ?? "");
  return segments.join(".");
}

function editBytes(change: (bytes: Buffer) => Buffer): (old: string) => string {
  return (old) => change(Buffer.from(old, "base64url")).toString("base64url");
}

const flipFirstBit = editBytes((bytes) => {
  bytes.writeUInt8(bytes.readUInt8(0) ^ 1, 0);
  return bytes;
});

function errorFrom(run: () => unknown): Error {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error("expected the call to throw an Error");
}

/** Every failed decryption must look the same, whatever the cause. */
function expectCannotDecrypt(value: string, context = CONTEXT): void {
  const error = errorFrom(() => decryptField(value, context));
  expect(error.message).toBe(CANNOT_DECRYPT);
  expect(error.cause).toBeUndefined();
}

beforeEach(() => {
  vi.stubEnv("FIELD_KEYS", `a:${KEY_A}`);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("round trip", () => {
  it.each([
    ["ordinary text", PLAIN],
    ["an empty string", ""],
    ["long text", "0123456789".repeat(100_000)],
    ["non-ASCII text", "Zoë 家族 👩‍👩‍👧 مرحبا e\u0301"],
    ["text with separators and control characters", "v1.a.b\n\0:,"],
  ])("returns %s unchanged", (_name, plain) => {
    expect(decryptField(encryptField(plain, CONTEXT), CONTEXT)).toBe(plain);
  });

  it("accepts a non-ASCII context", () => {
    expect(decryptField(encryptField(PLAIN, "家族"), "家族")).toBe(PLAIN);
  });

  it("refuses text that UTF-8 would silently change", () => {
    expect(() => encryptField("bad \ud800 text", CONTEXT)).toThrow(/not valid Unicode/);
  });
});

describe("context", () => {
  // Without one, a value would decrypt wherever someone copies it.
  it.each([
    ["empty", ""],
    ["only spaces", "  "],
    ["undefined", undefined],
    ["null", null],
    ["a number", 7],
    ["an object", {}],
  ])("throws when it is %s", (_name, context) => {
    const value = encryptField(PLAIN, CONTEXT);
    for (const run of [
      () => encryptField(PLAIN, context as string),
      () => decryptField(value, context as string),
    ]) {
      expect(errorFrom(run).message).toBe("A context is required: say which column and owner");
    }
  });
});

describe("format", () => {
  it("is v1.<keyId>.<iv>.<tag>.<data> with a 12-byte IV and 16-byte tag", () => {
    const segments = encryptField(PLAIN, CONTEXT).split(".");
    expect(segments).toHaveLength(5);
    const [version, keyId, iv = "", tag = "", data = ""] = segments;
    expect(version).toBe("v1");
    expect(keyId).toBe("a");
    expect(Buffer.from(iv, "base64url")).toHaveLength(12);
    expect(Buffer.from(tag, "base64url")).toHaveLength(16);
    expect(Buffer.from(data, "base64url")).toHaveLength(PLAIN.length);
  });

  it("uses a new IV every time", () => {
    const ivs = Array.from({ length: 1000 }, () => encryptField(PLAIN, CONTEXT).split(".")[2]);
    expect(new Set(ivs).size).toBe(1000);
  });

  it("still reads a stored v1 value", () => {
    // Built outside this package. If this fails, data already saved is unreadable.
    vi.stubEnv("FIELD_KEYS", `fixed:${Buffer.alloc(32, 7).toString("base64")}`);
    expect(
      decryptField(
        "v1.fixed.AAECAwQFBgcICQoL.PghEpV9dk-hBpwm3GAL0eg.a_iHBHVsrSAUn5b5gSoJjg",
        CONTEXT,
      ),
    ).toBe(PLAIN);
  });
});

describe("failed decryption", () => {
  it.each(["iv", "tag", "data"] as const)("rejects a changed %s", (part) => {
    expectCannotDecrypt(replacePart(encryptField(PLAIN, CONTEXT), part, flipFirstBit));
  });

  it("rejects the wrong context", () => {
    expectCannotDecrypt(encryptField(PLAIN, CONTEXT), "TotpCredential.secretEnc:user-2");
  });

  it("does not confuse two contexts that UTF-8 would encode alike", () => {
    expectCannotDecrypt(encryptField(PLAIN, "\ud800"), "\ud801");
  });

  it("rejects an unknown key id", () => {
    const value = encryptField(PLAIN, CONTEXT);
    vi.stubEnv("FIELD_KEYS", `b:${KEY_B}`);
    expectCannotDecrypt(value);
  });

  it("rejects a different key under the same id", () => {
    const value = encryptField(PLAIN, CONTEXT);
    vi.stubEnv("FIELD_KEYS", `a:${KEY_B}`);
    expectCannotDecrypt(value);
  });

  it("rejects a changed key id even when both ids hold the same key", () => {
    vi.stubEnv("FIELD_KEYS", `a:${KEY_A},b:${KEY_A}`);
    expectCannotDecrypt(replacePart(encryptField(PLAIN, CONTEXT), "keyId", () => "b"));
  });

  it.each([4, 8, 12, 15])("rejects a tag cut to %i bytes", (length) => {
    const cut = editBytes((bytes) => bytes.subarray(0, length));
    expectCannotDecrypt(replacePart(encryptField(PLAIN, CONTEXT), "tag", cut));
  });

  it.each(["iv", "tag"] as const)("rejects an %s that is too long", (part) => {
    const extend = editBytes((bytes) => Buffer.concat([bytes, Buffer.alloc(1)]));
    expectCannotDecrypt(replacePart(encryptField(PLAIN, CONTEXT), part, extend));
  });

  it.each(["iv", "tag", "data"] as const)("rejects a %s in non-standard base64url", (part) => {
    const value = encryptField(PLAIN, CONTEXT);
    expectCannotDecrypt(replacePart(value, part, (old) => `${old}=`));
    expectCannotDecrypt(replacePart(value, part, (old) => `${old}!`));
  });

  it.each([
    ["an empty value", () => ""],
    ["plain text", () => PLAIN],
    ["only separators", () => "...."],
    ["a missing part", (value: string) => value.slice(0, value.lastIndexOf("."))],
    ["an extra part", (value: string) => `${value}.`],
    ["another version", (value: string) => replacePart(value, "version", () => "v2")],
    ["an empty IV", (value: string) => replacePart(value, "iv", () => "")],
    [
      "an object property name as key id",
      (value: string) => replacePart(value, "keyId", () => "constructor"),
    ],
  ])("rejects %s", (_name, change) => {
    expectCannotDecrypt(change(encryptField(PLAIN, CONTEXT)));
  });
});

describe("key rotation", () => {
  it("reads old values and writes with the first key after a new key is added", () => {
    const old = encryptField(PLAIN, CONTEXT);
    vi.stubEnv("FIELD_KEYS", `b:${KEY_B},a:${KEY_A}`);
    expect(decryptField(old, CONTEXT)).toBe(PLAIN);

    const fresh = encryptField(PLAIN, CONTEXT);
    expect(fresh.split(".")[1]).toBe("b");
    expect(decryptField(fresh, CONTEXT)).toBe(PLAIN);
  });
});

describe("FIELD_KEYS", () => {
  it("can be checked before anything is encrypted", () => {
    expect(() => assertFieldKeys()).not.toThrow();
  });

  const SHORT_KEY = randomBytes(31).toString("base64");
  const LONG_KEY = randomBytes(33).toString("base64");

  it.each([
    ["missing", undefined],
    ["empty", ""],
  ])("throws when it is %s", (_name, keys) => {
    const value = encryptField(PLAIN, CONTEXT);
    vi.stubEnv("FIELD_KEYS", keys);
    expect(() => assertFieldKeys()).toThrow("FIELD_KEYS is not set");
    expect(() => encryptField(PLAIN, CONTEXT)).toThrow("FIELD_KEYS is not set");
    expect(() => decryptField(value, CONTEXT)).toThrow("FIELD_KEYS is not set");
  });

  it.each([
    ["no separator", KEY_A],
    ["an empty key id", `:${KEY_A}`],
    ["a dot in the key id", `a.b:${KEY_A}`],
    ["a space in the key id", `a b:${KEY_A}`],
    ["a newline after the key id", `a\n:${KEY_A}`],
    ["a non-ASCII key id", `clé:${KEY_A}`],
    ["a slash in the key id", `a/b:${KEY_A}`],
    ["a second colon", `a:b:${KEY_A}`],
    ["an empty key", "a:"],
    ["a short key", `a:${SHORT_KEY}`],
    ["a long key", `a:${LONG_KEY}`],
    ["a key that is not base64", `a:${"!".repeat(44)}`],
    ["a stray character in the key", `a:${KEY_A}!`],
    ["a trailing comma", `a:${KEY_A},`],
    ["a bad later entry", `a:${KEY_A},b:${SHORT_KEY}`],
    ["a repeated key id", `a:${KEY_A},a:${KEY_B}`],
  ])("rejects %s without leaking keys or plaintext", (_name, keys) => {
    const value = encryptField(PLAIN, CONTEXT);
    vi.stubEnv("FIELD_KEYS", keys);
    for (const run of [
      () => assertFieldKeys(),
      () => encryptField(PLAIN, CONTEXT),
      () => decryptField(value, CONTEXT),
    ]) {
      const error = errorFrom(run);
      expect(error.message).toMatch(/^FIELD_KEYS entry \d+ /);
      const shown = `${error.message}\n${error.stack ?? ""}`;
      for (const secret of [KEY_A, KEY_B, SHORT_KEY, LONG_KEY, PLAIN]) {
        expect(shown).not.toContain(secret);
      }
      expect(error.cause).toBeUndefined();
    }
  });
});
