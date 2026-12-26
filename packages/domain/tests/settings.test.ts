import { describe, expect, it } from "vitest";

import { familyEnabled } from "../src/index.js";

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
