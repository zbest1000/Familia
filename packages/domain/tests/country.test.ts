import { describe, expect, it } from "vitest";

import { CountryCode, localeOf, usualUnits } from "../src/index.js";

describe("CountryCode", () => {
  it("has every assigned code once", () => {
    expect(CountryCode.options).toHaveLength(249);
    expect(new Set(CountryCode.options).size).toBe(249);
  });

  it.each(["US", "DE", "GB", "MM", "LR", "TW", "AX"])("takes %s", (code) => {
    expect(CountryCode.parse(code)).toBe(code);
  });

  // The last four are used elsewhere, but ISO has not assigned them.
  it.each(["XX", "us", "USA", "", "UK", "EU", "XK", "AN"])("refuses %j", (code) => {
    expect(CountryCode.safeParse(code).success).toBe(false);
  });
});

describe("usualUnits", () => {
  it("is imperial in three countries only", () => {
    const imperial = CountryCode.options.filter((code) => usualUnits(code) === "imperial");
    expect(imperial.sort()).toEqual(["LR", "MM", "US"]);
    expect(usualUnits("DE")).toBe("metric");
  });
});

describe("localeOf", () => {
  it("is the English of the country, or else a neutral one", () => {
    expect(["US", "CA", "DE", "MX", null].map(localeOf)).toEqual([
      ...["en-US", "en-CA", "en-DE", "en-GB", "en-GB"],
    ]);
  });
});
