import { describe, expect, it } from "vitest";

import { familyEnabled, openCountries, supportEmail, testersOnly } from "../src/index.js";

describe("familyEnabled", () => {
  it.each(["0", "false"])("is off for %j", (value) => {
    expect(familyEnabled(value)).toBe(false);
  });

  it.each([undefined, "", "1", "true"])("is on for %j", (value) => {
    expect(familyEnabled(value)).toBe(true);
  });

  it.each(["yes", "TRUE ", "on"])("refuses %j rather than guess", (value) => {
    expect(() => familyEnabled(value)).toThrow("FAMILY_ENABLED must be 1 or 0");
  });
});

describe("testersOnly", () => {
  it.each([undefined, "", "0", "false"])("is off for %j", (value) => {
    expect(testersOnly(value)).toBe(false);
  });

  it.each(["1", "true"])("is on for %j", (value) => {
    expect(testersOnly(value)).toBe(true);
  });

  it.each(["yes", "TRUE ", "on"])("refuses %j rather than guess", (value) => {
    expect(() => testersOnly(value)).toThrow("Refusing to start: TESTERS_ONLY must be 1 or 0");
  });
});

describe("openCountries", () => {
  it.each([undefined, ""])("is only the US for %j", (value) => {
    expect(openCountries(value)).toEqual(["US"]);
  });

  it("reads a list", () => {
    expect(openCountries("US")).toEqual(["US"]);
    expect(openCountries("DE, US")).toEqual(["DE", "US"]);
  });

  it.each(["US,XX", "us", "US DE", ",", "US,", "*"])("refuses %j", (value) => {
    expect(() => openCountries(value)).toThrow("Refusing to start: OPEN_COUNTRIES must list");
  });
});

describe("supportEmail", () => {
  it("is the address in the form that the app stores", () => {
    expect(supportEmail(" Support@Example.com")).toBe("support@example.com");
  });

  it.each([undefined, "", "support", "Support <support@example.com>"])("refuses %j", (value) => {
    expect(() => supportEmail(value)).toThrow("Refusing to start: SUPPORT_EMAIL must be");
  });
});
