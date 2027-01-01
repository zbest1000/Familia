// The files for widgets, watch and Siri. The same examples are for the types in Swift, so what is
// checked here is in fixtures/glance and not in this file.

import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  CardFile,
  ForWatch,
  FromWatch,
  Glance,
  GlanceAction,
  GlanceDoses,
  GlanceSettled,
  GlanceWaiting,
  GlanceWhose,
  firstOpenDoseDay,
  isUpToDate,
  readGlanceFile,
  shownDose,
} from "../src/index.js";

const folder = new URL("../fixtures/glance/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), "utf8");
const files = (inside = "") =>
  readdirSync(new URL(inside, folder), { withFileTypes: true })
    .filter((file) => file.isFile())
    .map(({ name }) => `${inside}${name}`);

/** A file is named after what it is an example of: "glance.next-dose.json". */
const KINDS = {
  glance: Glance,
  waiting: GlanceWaiting,
  doses: GlanceDoses,
  whose: GlanceWhose,
  settled: GlanceSettled,
  "for-watch": ForWatch,
  "card-file": CardFile,
  "from-watch": FromWatch,
  action: GlanceAction,
};
const kindOf = (name: string) => {
  const kind = name.slice(name.lastIndexOf("/") + 1).split(".")[0] ?? "";
  const schema = Object.entries(KINDS).find(([key]) => key === kind)?.[1];
  if (!schema) throw new Error(`no kind for ${name}`);
  return schema;
};

describe("the example files", () => {
  it.each(files())("%s is read, with nothing changed", (name) => {
    expect(readGlanceFile(kindOf(name), read(name))).toEqual(JSON.parse(read(name)));
  });

  it("there is at least one of each kind", () => {
    const found = new Set(files().map((name) => name.split(".")[0]));
    expect([...found].sort()).toEqual(Object.keys(KINDS).sort());
  });

  it.each(files("broken/"))("%s is read as nothing", (name) => {
    expect(readGlanceFile(kindOf(name), read(name))).toBeNull();
  });

  it("a file that isn't there is nothing too", () => {
    expect(readGlanceFile(Glance, null)).toBeNull();
    expect(readGlanceFile(Glance, "")).toBeNull();
  });
});

type Shown = { says: string; now: string; times: never[]; waiting: string[]; expect: object };
describe("which dose time is shown", () => {
  it.each(JSON.parse(read("rules/shown.json")) as Shown[])("$says", (one) => {
    expect(shownDose(one.times, one.now, one.waiting)).toEqual(one.expect);
  });
});

describe("whether times and counts may be shown", () => {
  const { head, cases } = JSON.parse(read("rules/up-to-date.json")) as {
    head: Glance;
    cases: { says: string; now: string; timeZone: string; isUpToDate: boolean }[];
  };
  it.each(cases)("$says: $isUpToDate", ({ now, timeZone, isUpToDate: is }) => {
    expect(isUpToDate(head, new Date(now), timeZone)).toBe(is);
  });
});

// The watch and Siri are only in Swift, and so are their lists. Here is what both sides share: the
// files that the lists come from, and the day from which a dose is open.
describe("which doses can be marked on a watch or with Siri", () => {
  type Case = { says: string; now: string; times: unknown[]; expect: { firstOpenDay: string } };
  const head = JSON.parse(read("doses.some.json")) as GlanceDoses;
  it.each(JSON.parse(read("rules/to-mark.json")) as Case[])(
    "$says",
    ({ now, times, expect: is }) => {
      expect(GlanceDoses.safeParse({ ...head, times }).success).toBe(true);
      expect(firstOpenDoseDay(now)).toBe(is.firstOpenDay);
    },
  );
});
