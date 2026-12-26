import { describe, expect, it } from "vitest";

import { canBeSeen, isBirthDate, User } from "../src/index.js";

describe("isBirthDate", () => {
  const today = "2026-12-26";

  it.each(["1900-01-01", "1985-05-01", "2024-02-29", today])("takes %s", (date) => {
    expect(isBirthDate(date, today)).toBe(true);
  });

  it.each([
    "1899-12-31",
    "2026-12-27",
    "2085-01-01",
    "2020-99-99",
    "2023-02-29",
    "19855-05-01",
    "1985",
    "",
  ])("refuses %j", (date) => {
    expect(isBirthDate(date, today)).toBe(false);
  });
});

it("knows text that nobody can see", () => {
  expect(["Ada", " ü ", "明"].every(canBeSeen)).toBe(true);
  expect(["", "  ", "\u200b\u3164", "\n"].some(canBeSeen)).toBe(false);
});

it("a person without a last name has null there, as the API sends it", () => {
  const { lastName } = User.shape;
  expect(lastName.safeParse(null).success).toBe(true);
  expect(lastName.safeParse("Example").success).toBe(true);
});
