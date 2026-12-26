import { expect, it } from "vitest";

import { doseOf } from "../src/index.js";

const none = { doseText: null, doseValue: null, doseUnit: null, route: null };

it.each([
  [{ doseText: "two tablets", doseValue: 10, doseUnit: "mg", route: "oral" }, "two tablets"],
  [{ doseValue: 10, doseUnit: "mg", route: "oral" }, "10 mg · oral"],
  [{ doseText: " ", doseValue: 0.5, doseUnit: "ml" }, "0.5 ml"],
  [{ doseValue: 0.0000001, doseUnit: "g" }, "0.0000001 g"],
  [{ doseValue: 10000, doseUnit: "IU" }, "10000 IU"],
  [{ doseValue: 5 }, "5 (unit not stated)"],
  [{ doseUnit: "mg", route: "oral" }, "oral"],
  [{}, null],
])("%o is shown as %s", (given, shown) => {
  expect(doseOf({ ...none, ...given })).toBe(shown);
});
