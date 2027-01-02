import { describe, expect, it } from "vitest";

import { importLines, missingLines } from "../src/index";

import type { ConnectImport } from "@familia/sdk";

const result = (some: Partial<ConnectImport> = {}): ConnectImport => ({
  ...{ added: 0, changed: 0, unchanged: 0, removedBefore: 0, withdrawn: [], otherPerson: [] },
  ...{ unreadable: [], notRead: [], cutOff: [], saysNoAllergies: false, endedAnswers: [] },
  ...some,
});

describe("what an import did", () => {
  it("says that nothing new came in only if it is so", () => {
    expect(importLines(result())).toEqual(["Nothing new came in."]);
    expect(importLines(result({ added: 1, changed: 2 }))).toEqual([
      "1 record came in.",
      "2 records have changed there. Please check them again.",
    ]);
    expect(importLines(result({ removedBefore: 1 }))[0]).toBe("Nothing new came in.");
  });

  it("names all that did not come in", () => {
    const text = importLines(
      result({
        unreadable: [{ kind: "visits", count: 2 }],
        notRead: ["results"],
        cutOff: ["conditions"],
        withdrawn: [{ kind: "vaccines", count: 1 }],
        otherPerson: [{ kind: "medications", count: 3 }],
        saysNoAllergies: true,
        endedAnswers: ["allergies"],
      } as never),
    ).join("\n");
    for (const kind of ["Visits (2)", "Lab results", "Conditions", "Vaccines (1)"]) {
      expect(text).toContain(kind);
    }
    expect(text).toContain("Medications (3)");
    expect(text).toContain("no known allergies");
    expect(text).toContain("We took that answer back.");
  });

  it("has what is missing about allergies first", () => {
    const lines = missingLines({
      unreadable: [{ kind: "visits", count: 1 }],
      notRead: [],
      cutOff: ["allergies"],
    });
    expect(lines[0]).toContain("Allergies");
    expect(lines).toHaveLength(2);
  });
});
