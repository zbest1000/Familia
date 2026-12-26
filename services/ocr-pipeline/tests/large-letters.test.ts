import { expect, it } from "vitest";

import { readAgainAt } from "../src/large-letters";

/** Tesseract's table: eleven columns with numbers, then the word. */
const table = (...words: [string, number][]) =>
  words.map(([word, height]) => `5\t1\t1\t1\t1\t1\t0\t0\t9\t${height}\t95\t${word}`).join("\n");

it("reads a picture again when all of its words are very large", () => {
  expect(readAgainAt(table(["Lab", 200], ["report", 240]), 24_000_000)).toBe(0.2);
  expect(readAgainAt(table(["Lab", 30], ["report", 40]), 24_000_000)).toBeNull();
});

it("does not make small print smaller because of a large heading or a dash", () => {
  expect(readAgainAt(table(["REPORT", 300], ["LDL", 30]), 24_000_000)).toBeNull();
  expect(readAgainAt(table(["-", 5], ["Lab", 200]), 24_000_000)).toBe(0.2);
});

it("reads a large picture again in which nothing was found, but not a small one", () => {
  expect(readAgainAt("1\t1\t0\t0\t0\t0\t0\t0\t8000\t3000\t-1\t", 24_000_000)).toBeCloseTo(0.289);
  expect(readAgainAt("", 1_000_000)).toBeNull();
});
