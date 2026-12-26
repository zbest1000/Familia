import { expect, it } from "vitest";

import { ageOn } from "../src/index.js";

it.each([
  ["2008-06-15", "2026-06-14", 17],
  ["2008-06-15", "2026-06-15", 18],
  ["2008-06-15", "2026-12-31", 18],
  ["2008-12-31", "2026-01-01", 17],
  ["2026-06-15", "2026-06-15", 0],
  // Born on 29 February: on that day in a leap year, or else on 1 March.
  ["2008-02-29", "2026-02-28", 17],
  ["2008-02-29", "2026-03-01", 18],
  ["2008-02-29", "2028-02-28", 19],
  ["2008-02-29", "2028-02-29", 20],
])("someone born on %s is on %s %i years old", (born, today, age) => {
  expect(ageOn(born, today)).toBe(age);
});
