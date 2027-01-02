import { describe, expect, it } from "vitest";

import {
  FamilySharingInput,
  notesIn,
  isSameChoice,
  notIncluded,
  PersonSharingInput,
  SHARED_KINDS,
  sharedWith,
  SharedKind,
  type SharingChoices,
} from "../src/sharing.js";

const [ANN, BEN, HOME, COUSINS] = [1, 2, 3, 4].map(
  (n) => `00000000-0000-4000-8000-00000000000${n}`,
) as [string, string, string, string];

const none: SharingChoices = { families: [], people: [] };
const family = (over: Partial<SharingChoices["families"][number]> = {}) => ({
  ...{ familyId: HOME, kinds: ["allergies" as const], notes: false, people: [ANN, BEN] },
  ...over,
});

describe("the kinds", () => {
  it("never have the period calendar, a pregnancy, documents or the health questions", () => {
    for (const kind of ["cycle", "period_calendar", "pregnancy", "documents", "health_profile"]) {
      expect(SharedKind.safeParse(kind).success, kind).toBe(false);
    }
    expect(SHARED_KINDS.filter((kind) => /cycle|period|pregnan|document/.test(kind))).toEqual([]);
  });
});

describe("sharedWith", () => {
  it("is nothing as long as nothing was chosen", () => {
    const nothing = { from: "nothing", kinds: [], someOf: [], notesOf: [] };
    expect(sharedWith(ANN, none)).toEqual(nothing);
    // Nor for someone who joined after the choice.
    expect(sharedWith(ANN, { families: [family({ people: [BEN] })], people: [] })).toEqual(nothing);
  });

  it("puts together what is chosen for the families that include them, and notes by kind", () => {
    const families = [
      family(),
      family({ familyId: COUSINS, kinds: ["visits", "allergies"], notes: true, people: [ANN] }),
    ];
    expect(sharedWith(ANN, { families, people: [] })).toEqual({
      ...{ from: "family", kinds: ["allergies", "visits"], someOf: [] },
      notesOf: ["allergies", "visits"],
    });
    expect(sharedWith(BEN, { families, people: [] })).toMatchObject({
      ...{ kinds: ["allergies"], notesOf: [] },
    });
  });

  it("never says that notes go with a kind whose family has none", () => {
    const families = [
      family({ kinds: ["conditions"], notes: true }),
      family({ familyId: COUSINS, kinds: ["medications", "emergency_card"] }),
    ];
    const now = sharedWith(ANN, { families, people: [] });
    expect(now).toMatchObject({
      ...{ kinds: ["conditions", "medications", "emergency_card"], notesOf: ["conditions"] },
    });
    expect(notesIn(now)).toBe("some");
    // The same kind in both: the notes of one count, as in the database.
    const both = [...families, family({ kinds: ["medications"], notes: true })];
    expect(notesIn(sharedWith(ANN, { families: both, people: [] }))).toBe("all");
    expect(notesIn(sharedWith(ANN, { families: [family()], people: [] }))).toBe("none");
  });

  it("lets a choice for the member count instead, whether it is more or less", () => {
    const with_ = (kinds: SharedKind[]) =>
      sharedWith(ANN, {
        families: [family()],
        people: [{ userId: ANN, kinds, notes: false, items: [] }],
      });
    expect(with_([])).toMatchObject({ from: "person", kinds: [] });
    expect(with_(["visits"])).toMatchObject({ from: "person", kinds: ["visits"] });
  });

  it("tells whole kinds from single sensitive records", () => {
    const items = [
      { kind: "conditions" as const, id: HOME },
      { kind: "visits" as const, id: HOME },
    ];
    const people = [{ userId: ANN, kinds: ["visits" as const], notes: true, items }];
    expect(sharedWith(ANN, { families: [], people })).toMatchObject({
      ...{ kinds: ["visits"], someOf: ["conditions"], notesOf: ["conditions", "visits"] },
    });
  });
});

describe("notIncluded", () => {
  it("names the members who came after the choice, and nobody without one", () => {
    const members = [{ userId: ANN }, { userId: BEN }];
    expect(notIncluded(members, family({ people: [BEN] }))).toEqual([{ userId: ANN }]);
    expect(notIncluded(members, undefined)).toEqual([]);
  });
});

describe("isSameChoice", () => {
  it("tells whether something was changed since it was shown, whatever the order", () => {
    const shown = family({ kinds: ["allergies", "visits"] });
    expect(
      isSameChoice(shown, family({ kinds: ["visits", "allergies"], people: [BEN, ANN] })),
    ).toBe(true);
    for (const changed of [
      undefined,
      family({ kinds: ["allergies"] }),
      family({ kinds: ["allergies", "vaccines"] }),
      family({ kinds: ["allergies", "visits"], notes: true }),
      family({ kinds: ["allergies", "visits"], people: [ANN] }),
    ]) {
      expect(isSameChoice(shown, changed)).toBe(false);
    }
  });
});

describe("what the API takes", () => {
  it("refuses a kind that can't be shared, and anything misspelled", () => {
    const right = { familyId: HOME, kinds: ["visits"], notes: false, people: [] };
    expect(FamilySharingInput.safeParse(right).success).toBe(true);
    expect(FamilySharingInput.safeParse({ ...right, kinds: ["pregnancy"] }).success).toBe(false);
    expect(FamilySharingInput.safeParse({ ...right, note: true }).success).toBe(false);
  });

  it("takes sensitive records only for one member, and only of kinds that have them", () => {
    const setting = { kinds: [], notes: false, items: [{ kind: "conditions", id: HOME }] };
    expect(PersonSharingInput.safeParse({ userId: ANN, setting }).success).toBe(true);
    expect(PersonSharingInput.safeParse({ userId: ANN, setting: null }).success).toBe(true);
    const wrong = { ...setting, items: [{ kind: "check_ins", id: HOME }] };
    expect(PersonSharingInput.safeParse({ userId: ANN, setting: wrong }).success).toBe(false);
  });
});
