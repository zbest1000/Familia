// The rules that the widgets of both kinds of phone have, with the cases that the tests in Swift read
// too: packages/domain/fixtures/glance/rules.

import { readFileSync } from "node:fs";

import { Glance } from "@familia/domain";
import { describe, expect, it, vi } from "vitest";

import { timeAt } from "../src/ui/Sky";
import { nextChange } from "../src/widgets/next-change";
import { sceneIn } from "../src/widgets/sky-picture";

import type { TimeOfDay } from "../src/ui/Sky";

vi.mock("react-native", () => import("./react-native"));

const cases = <T,>(name: string): T =>
  JSON.parse(
    readFileSync(
      new URL(`../../../packages/domain/fixtures/glance/rules/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as T;

type Changes = { says: string; now: string; timeZone: string; glance: Glance; expect: string[] };
describe("when a widget changes by itself", () => {
  it.each(cases<Changes[]>("changes"))("$says", ({ now, timeZone, glance, expect: is }) => {
    const found: string[] = [];
    let at = nextChange(Glance.parse(glance), new Date(now), timeZone);
    while (at && found.length < 50) {
      found.push(at.toISOString());
      at = nextChange(glance, at, timeZone);
    }
    expect(found).toEqual(is);
  });
});

type Sky = {
  hours: TimeOfDay[];
  scenes: {
    sky: TimeOfDay;
    width: number;
    height: number;
    expect: { hills: Record<string, number>; sun: Record<string, number> };
  }[];
};
describe("the sky", () => {
  const { hours, scenes } = cases<Sky>("sky");

  it("is one of four at each hour", () => {
    expect(Array.from({ length: 24 }, (_, hour) => timeAt(hour))).toEqual(hours);
  });

  it.each(scenes)(
    "has its place in $width x $height, $sky",
    ({ sky, width, height, expect: is }) => {
      const { hills, sun } = sceneIn(sky, width, height);
      for (const [name, value] of Object.entries({ ...is.hills, ...is.sun })) {
        const found = new Map(Object.entries({ ...hills, ...sun })).get(name);
        expect(found, name).toBeCloseTo(value, 2);
      }
    },
  );
});
