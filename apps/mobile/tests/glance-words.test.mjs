// The words of the widgets, the watch and Siri in Swift come from packages/copy.

import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FILE, current, swiftFor } from "../../../tools/glance-words.mjs";

const { en, APP_NAME } = await import("@familia/copy");

describe("the words in Swift", () => {
  it("are those of packages/copy. If not: node tools/glance-words.mjs", () => {
    expect(readFileSync(FILE, "utf8")).toBe(current());
  });

  it("have a value as one of the function, a number as Int", () => {
    const words = { ...en, "siri.test": 'Say "{time}"\\ {count} of {count}\u00a0{name}' };
    expect(swiftFor(words, APP_NAME)).toContain(
      '  static func siriTest(time: String, count: Int, name: String) -> String {\n    "Say \\"\\(time)\\"\\\\ \\(count) of \\(count)\\u{a0}\\(name)"\n  }\n',
    );
  });

  it("stop if two have the same name, or one is gone", () => {
    expect(() =>
      swiftFor({ ...en, "siri.a.bC": "x", "siri.a.b.c": "y", "siri.aB.c": "z" }, "A"),
    ).toThrow("siri.a.b.c");
    const { "action.undo": _, ...rest } = en;
    expect(() => swiftFor(rest, "A")).toThrow("action.undo");
  });

  it("say nothing that only Android says", () => {
    expect(current()).not.toContain("widgetSaidOn");
  });
});
