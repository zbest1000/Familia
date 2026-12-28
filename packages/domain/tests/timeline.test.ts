import { describe, expect, it } from "vitest";

import { byYearAndMonth, findWords, newestFirst, wordsOf } from "../src/index.js";

const row = (key: string, at: string, addedAt = "2026-01-01T00:00:00.000Z") => ({
  key,
  at,
  addedAt,
});
const keys = (items: { key: string }[]) => items.map(({ key }) => key);

describe("newestFirst", () => {
  it("puts what is known less exactly after the rest of its month or year, and no date last", () => {
    const items = [
      row("no date", ""),
      row("year", "2024"),
      row("month", "2024-03"),
      row("day", "2024-03-01"),
      row("time", "2024-03-01T10:30"),
      row("january", "2024-01-31"),
      row("next year", "2025"),
      row("coming", "2031-02-01"),
    ];
    expect(keys(newestFirst(items))).toEqual([
      ...["coming", "next year", "time", "day", "month", "january", "year", "no date"],
    ]);
    // What it was given stays as it is.
    expect(items[0]?.key).toBe("no date");
  });

  it("with the same date, puts what was added later first, and the end before the start", () => {
    const items = [
      row("a:0", "2024-03"),
      row("a:1", "2024-03"),
      row("b:0", "2024-03", "2026-02-01T00:00:00.000Z"),
    ];
    expect(keys(newestFirst(items))).toEqual(["b:0", "a:1", "a:0"]);
  });
});

describe("byYearAndMonth", () => {
  it("makes one group for each year and month, also where neither is known", () => {
    const items = [
      row("a", "2024-03-04"),
      row("b", "2023"),
      row("c", ""),
      row("d", "2024-03"),
      row("e", "2023-03-09T08:00"),
      row("f", "2024-11"),
    ];
    const found = byYearAndMonth(items).map(({ year, months }) => [
      year,
      months.map(({ month, items: some }) => [month, keys(some)]),
    ]);
    expect(found).toEqual([
      [
        "2024",
        [
          ["11", ["f"]],
          ["03", ["a", "d"]],
        ],
      ],
      [
        "2023",
        [
          ["03", ["e"]],
          ["", ["b"]],
        ],
      ],
      ["", [["", ["c"]]]],
    ]);
    expect(byYearAndMonth([])).toEqual([]);
  });
});

describe("the search", () => {
  const find = (search: string) =>
    findWords(
      wordsOf(search),
      ["Crème for eczema", "Medication", "Start: March 4, 2019"],
      [
        { label: "Notes", text: "Dr. Chen said twice a day" },
        { label: "Reason", text: "Itching (elbow)" },
      ],
    );

  it("finds everything if there is nothing to look for", () => {
    expect(wordsOf("  , ")).toEqual([]);
    expect(find(" ")).toEqual([]);
  });

  it("needs every word, in any order, without capitals and accents", () => {
    expect(find("2019 CREME, march")).toEqual([]);
    expect(find("crème")).toEqual([]);
    expect(find("creme 2020")).toBeNull();
  });

  it("says in which details a word is that the row doesn't show", () => {
    expect(find("eczema chen")).toEqual(["Notes"]);
    expect(find("chen elbow")).toEqual(["Notes", "Reason"]);
    expect(find("chen knee")).toBeNull();
  });

  it("takes signs as they are, not as a pattern", () => {
    expect(find("(elbow)")).toEqual(["Reason"]);
    expect(find(".*")).toBeNull();
  });
});
