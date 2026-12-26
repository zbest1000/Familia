import { expect, it } from "vitest";

import { storable } from "../src/storable";

const EMOJI = "\u{1F600}";
const [FIRST, SECOND] = EMOJI.split("");

it("cleans every text, also inside lists", () => {
  const data = {
    rawText: `a\0b ${EMOJI} ${FIRST}`,
    pages: 2,
    parts: [{ name: "LDL", value: `1\x0010`, page: null, unit: `${SECOND}mg` }],
  };
  expect(storable(data)).toEqual({
    rawText: `ab ${EMOJI} \uFFFD`,
    pages: 2,
    parts: [{ name: "LDL", value: "110", page: null, unit: "\uFFFDmg" }],
  });
});

it("replaces halves in the wrong order", () => {
  expect(storable(`${SECOND}${FIRST}`)).toBe("\uFFFD\uFFFD");
});
