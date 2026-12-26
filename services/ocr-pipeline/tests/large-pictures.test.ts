import { expect, it } from "vitest";

import { madeSmaller } from "../src/large-pictures";

const ONE_BIT = 1;
const RGB = 2;

it("averages the colours of each square, also of those at the edge", () => {
  const row = (...greys: number[]) => greys.flatMap((grey) => [grey, 0, 255 - grey]);
  const data = Uint8Array.from([...row(0, 100, 50), ...row(200, 100, 70), ...row(10, 30, 9)]);
  const { width, height, data: smaller } = madeSmaller({ width: 3, height: 3, kind: RGB, data }, 2);
  expect([width, height]).toEqual([2, 2]);
  expect([...(smaller ?? [])]).toEqual(row(100, 60, 20, 9));
});

it("makes grey of black and white", () => {
  // Nine pixels take two bytes. A one is white.
  const data = Uint8Array.from([0b11001000, 0b10000000, 0b11000000, 0b00000000]);
  const result = madeSmaller({ width: 9, height: 2, kind: ONE_BIT, data }, 2);
  expect(result).toMatchObject({ width: 5, height: 1, kind: RGB });
  const greys = [...(result.data ?? [])].filter((_, i) => i % 3 === 0);
  expect(greys).toEqual([255, 0, 64, 0, 128]);
});
