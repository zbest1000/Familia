// The icons and the sky in Swift come from src/ui.

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FILE, current, simple } from "../../../tools/glance-shapes.mjs";

const numbersOf = (path) =>
  path
    .split(" ")
    .filter((one) => one.toUpperCase() === one.toLowerCase())
    .map(Number);

describe("the shapes in Swift", () => {
  it("are those of the app. If not: node tools/glance-shapes.mjs", () => {
    expect(readFileSync(FILE, "utf8")).toBe(current());
  });

  it("have only the steps that Swift reads", () => {
    const lines = [...current().matchAll(/static let \w+ = "([^"]+)"/g)].map(([, path]) => path);
    expect(lines).toHaveLength(8);
    for (const path of lines) {
      for (const one of path.split(" ")) expect(one).toMatch(/^([MLCZ]|-?\d+(\.\d+)?)$/);
    }
  });
});

describe("a path with only four kinds of steps", () => {
  it("has whole positions, and lines after going somewhere", () => {
    expect(simple("M4 11l8-7 8 7v9h-5z")).toBe("M 4 11 L 12 4 L 20 11 L 20 20 L 15 20 Z");
    expect(simple("m1 1 2 2z l1 0")).toBe("M 1 1 L 3 3 Z L 2 1");
  });

  it("goes on in the same direction with S, and not after a line", () => {
    expect(simple("M0 0C1 2 3 4 5 5S9 9 10 5")).toBe("M 0 0 C 1 2 3 4 5 5 C 7 6 9 9 10 5");
    expect(simple("M8 14s1.5 2 4 2")).toBe("M 8 14 C 8 14 9.5 16 12 16");
  });

  it("has a round arc, also where its flags stand together", () => {
    const circle = simple("M3 0a3 3 0 10-6 0 3 3 0 006 0");
    expect(circle).toBe(simple("M3 0A3 3 0 1 0 -3 0A3 3 0 0 0 3 0"));
    let [x, y] = [3, 0];
    for (const curve of circle.split(" C ").slice(1)) {
      const [a, b, c, d, e, f] = numbersOf(curve);
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const at = (p0, p1, p2, p3) =>
          (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3;
        expect(Math.hypot(at(x, a, c, e), at(y, b, d, f))).toBeCloseTo(3, 2);
      }
      [x, y] = [e, f];
    }
    expect([x, y]).toEqual([3, 0]);
  });

  it("stops at anything else", () => {
    for (const path of ["4 11", "M4", "M4 x", "M0 0Q1 1 2 2", "M0 0A3 3 0 2 0 1 1"]) {
      expect(() => simple(path), path).toThrow();
    }
  });
});
