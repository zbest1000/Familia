import { describe, expect, it } from "vitest";

import { SecondStepCode, secondStepCodeKind } from "../src/index.js";

const RECOVERY = "ABCDEFGHJKMNPQRSTUVW";

describe("SecondStepCode", () => {
  it.each([
    ["123456", "123456", "authenticator"],
    [" 123 456 ", "123456", "authenticator"],
    ["123456 654321", "123456654321", "authenticatorPair"],
    [RECOVERY, RECOVERY, "recovery"],
    ["abcd-efgh-jkmn-pqrs-tuvw", RECOVERY, "recovery"],
  ] as const)("reads %j", (typed, code, kind) => {
    expect(SecondStepCode.parse(typed)).toBe(code);
    expect(secondStepCodeKind(code)).toBe(kind);
  });

  it.each([
    "",
    "12345",
    "1234567",
    "12345678",
    "12345678901",
    "1234567890123",
    "١٢٣٤٥٦",
    "12345a",
    RECOVERY.slice(1),
    `${RECOVERY}A`,
    `0${RECOVERY.slice(1)}`,
    `${" ".repeat(60)}123456`,
  ])("refuses %j", (typed) => {
    expect(SecondStepCode.safeParse(typed).success).toBe(false);
  });
});
