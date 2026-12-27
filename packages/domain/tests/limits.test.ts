import { describe, expect, it } from "vitest";

import {
  canBeSeen,
  hasHiddenCharacters,
  isBirthDate,
  User,
  withoutHiddenCharacters,
} from "../src/index.js";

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

describe("hidden characters in a name", () => {
  it.each([
    "Zoë O'Brien-Smith",
    "Аnna", // with a Cyrillic A
    "سارا علی\u200Cزاده", // Persian, with a non-joiner
    "श्री\u200Dमान क्\u200Cष", // Hindi, with a joiner and a non-joiner
    "ශ්\u200Dරී", // Sinhala
    "👨\u200D👩\u200D👧 at home",
    "❤\uFE0F\u200D🔥",
    "👩🏽\u200D⚕\uFE0F",
    "The 1\uFE0F⃣ family",
    "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}", // the flag of Scotland
    "辻\u{E0100}", // a form of a Japanese character
    "עדה",
  ])("are not in %j", (name) => {
    expect(hasHiddenCharacters(name)).toBe(false);
    expect(withoutHiddenCharacters(name)).toBe(name);
  });

  it.each([
    ["Mom\u202E moc.elgoog", "Mom moc.elgoog"],
    ["\u2067Ada\u2069", "Ada"],
    ["Ada\u200F", "Ada"],
    ["An\u200Bna", "Anna"],
    ["An\u200Cna", "Anna"],
    ["An\u200Dna", "Anna"],
    ["An\u00ADna", "Anna"],
    ["An\u2060na", "Anna"],
    ["An\uFE0Fna", "Anna"],
    ["An\u{E0061}na", "Anna"],
    ["👨\u200D", "👨"],
    ["a\nb", "a b"],
    ["a\u2028b", "a b"],
    ["a\u0007b", "ab"],
  ])("are in %j", (name, without) => {
    expect(hasHiddenCharacters(name)).toBe(true);
    expect(withoutHiddenCharacters(name)).toBe(without);
  });
});

it("a person without a last name has null there, as the API sends it", () => {
  const { lastName } = User.shape;
  expect(lastName.safeParse(null).success).toBe(true);
  expect(lastName.safeParse("Example").success).toBe(true);
});
