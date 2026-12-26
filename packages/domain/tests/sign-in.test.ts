import { describe, expect, it } from "vitest";

import { EmailAddress, SignInCode, normalizeSignInCode } from "../src/index.js";

describe("EmailAddress", () => {
  it.each([
    ["ada@example.com", "ada@example.com"],
    ["  Ada.L@Example.COM\n", "ada.l@example.com"],
  ])("reads %j as %s", (typed, email) => {
    expect(EmailAddress.parse(typed)).toBe(email);
  });

  it("rejects what is not an address", () => {
    expect(EmailAddress.safeParse("ada@").success).toBe(false);
  });
});

describe("SignInCode", () => {
  it.each([
    ["12345678", "12345678"],
    [" 1234 5678 ", "12345678"],
    ["1234-5678", "12345678"],
    ["ABCD-EFGH-JKMN", "ABCDEFGHJKMN"],
    [" abcd efgh–jkmn ", "ABCDEFGHJKMN"],
    ["234567892345", "234567892345"],
  ])("reads %j as %s", (typed, code) => {
    expect(normalizeSignInCode(typed)).toBe(code);
    expect(SignInCode.parse(typed)).toBe(code);
  });

  it.each([
    "",
    "123456",
    "1234567",
    "123456789",
    "ABCDEF",
    "ABCDEFGHJKMO",
    "ABCDEFGHJKM1",
    "ABCDEFGHJKMNP",
  ])("rejects %j", (typed) => {
    expect(SignInCode.safeParse(typed).success).toBe(false);
  });
});
