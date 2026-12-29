import { expect, it } from "vitest";

import { cleanText, shownName } from "../src/index.js";

it.each([
  ["Ada", "Ada"],
  ["Mom\u202E moc.elgoog", "Mom moc.elgoog"],
  ["Ada\u200F", "Ada"],
  // Kept apart from the sentence around it.
  ["עדה", "\u2068עדה\u2069"],
  ["\u2067سارا\u2069", "\u2068سارا\u2069"],
])("the name %j can stand in a sentence", (name, shown) => {
  expect(shownName(name)).toBe(shown);
});

it("a whole text only loses its hidden marks", () => {
  expect(cleanText("\u202Eעדה needs help")).toBe("עדה needs help");
});
