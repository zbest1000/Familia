import { describe, expect, it } from "vitest";

import { statesOtherDose } from "../src/index.js";

describe("a written dose beside a coded one", () => {
  it.each([
    ["10 mg", 20, "mg"],
    ["10 mg", 10, "g"],
    ["10mg", 20, "mg"],
    ["Take 10 mg twice daily with food", 20, "mg"],
    ["10 mg under the tongue", 20, "mg"],
    ["500 mcg", 5, "mg"],
    ["one tablet", 2, "tablet"],
    ["half a tablet", 1, "tablet"],
    ["10 mg tablet", 20, "mg"],
    ["1,000 IU", 100, "[iU]"],
    ["5 blobs", 6, "blob"],
    // Without a unit it can only mean the coded one.
    ["10", 20, "mg"],
  ])("%s is another dose than %d %s", (text, value, unit) => {
    expect(statesOtherDose(text, value, unit)).toBe(true);
  });

  it.each([
    ["10 mg", 10, "mg"],
    ["0.5 g once daily", 500, "mg"],
    ["500 µg", 0.5, "mg"],
    ["10", 10, "mg"],
    // Not to be compared
    ["two tablets", 20, "mg"],
    ["5 mL", 250, "mg"],
    ["every 8 hours", 20, "mg"],
    ["as directed", 20, "mg"],
    ["", 20, "mg"],
    // Not to be read for certain: it can be the same dose.
    ["2 tablets of 10 mg", 20, "mg"],
    ["2 x 10 mg", 20, "mg"],
    ["10 mg or 20 mg", 20, "mg"],
    ["up to 40 mg", 20, "mg"],
    ["5.000 mg", 5, "mg"],
  ])("%s may be %d %s", (text, value, unit) => {
    expect(statesOtherDose(text, value, unit)).toBe(false);
  });
});
