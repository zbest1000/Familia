import { describe, expect, it } from "vitest";

import { type ConsentKind, currentConsents, LEGAL, refuseDrafts } from "../src/index.js";

type Versions = NonNullable<Parameters<typeof currentConsents>[1]>;

/** The versions of `terms`, oldest first, each with whether it asks again. */
const terms = (...versions: [string, boolean][]): Versions => ({
  terms: versions.map(([version, asksAgain]) => ({ version, asksAgain })),
  health_data: [{ version: "h1", asksAgain: true }],
  family_name_age: [{ version: "f1", asksAgain: true }],
});

describe("currentConsents", () => {
  const accepted = [{ kind: "terms" as const, version: "1" }];

  it("knows the versions in LEGAL", () => {
    const all = Object.entries(LEGAL).map(([kind, { version }]) => ({
      kind: kind as ConsentKind,
      version,
    }));
    expect(currentConsents(all)).toEqual({
      terms: "current",
      health_data: "current",
      family_name_age: "current",
    });
    expect(currentConsents([])).toEqual({
      terms: "missing",
      health_data: "missing",
      family_name_age: "missing",
    });
  });

  it("keeps an older version until a later one asks again", () => {
    const state = (versions: Versions) => currentConsents(accepted, versions).terms;
    expect(state(terms(["1", true], ["2", false]))).toBe("current");
    expect(state(terms(["1", true], ["2", true]))).toBe("missing");
    // Also when the one that asks again is not the newest.
    expect(state(terms(["1", true], ["2", true], ["3", false]))).toBe("missing");
  });

  it("counts any accepted version that is still current", () => {
    const both = [{ kind: "terms" as const, version: "2" }, ...accepted];
    expect(currentConsents(both, terms(["1", true], ["2", true], ["3", false])).terms).toBe(
      "current",
    );
  });

  it("does not take a version of another kind, or one that never was", () => {
    const wrong = [
      { kind: "health_data" as const, version: "1" },
      { kind: "terms" as const, version: "h1" },
    ];
    expect(currentConsents(wrong, terms(["1", true]))).toEqual({
      terms: "missing",
      health_data: "missing",
      family_name_age: "missing",
    });
  });
});

describe("refuseDrafts", () => {
  it("lets testers use drafts, and nobody else", () => {
    expect(() => refuseDrafts({ testersOnly: true })).not.toThrow();
    expect(() => refuseDrafts({ testersOnly: false })).toThrow(
      "Refusing to start: these legal texts are drafts: terms, health_data, family_name_age.",
    );
  });
});

describe("the texts", () => {
  const text = (kind: ConsentKind) => LEGAL[kind].body.join(" ");

  it("are drafts, with a title and short paragraphs", () => {
    for (const { draft, title, body } of Object.values(LEGAL)) {
      expect(draft).toBe(true);
      expect(title).not.toBe("");
      expect(body.length).toBeGreaterThan(1);
      for (const paragraph of body) expect(paragraph.split(" ").length).toBeLessThan(60);
    }
  });

  it("say what the design asks for", () => {
    expect(text("terms")).toMatch(/medical advice/);
    expect(text("terms")).toMatch(/don't sell.*no ads/);
    expect(text("health_data")).toMatch(/HIPAA.*generally doesn't cover/);
    expect(text("health_data")).toMatch(/court can order/);
    expect(text("family_name_age")).toMatch(/name.*age in years.*join later/);
  });
});
