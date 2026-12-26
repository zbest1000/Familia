import { createCanvas } from "canvas";
import { expect, it } from "vitest";

import { LINES } from "./support/files";

it("draws text in the same font on every machine", () => {
  const context = createCanvas(1, 1).getContext("2d");
  context.font = "36px sans-serif";
  // Liberation Sans: see vitest.config.ts
  expect(LINES.map((line) => Math.round(context.measureText(line).width))).toEqual([164, 256, 372]);
});
