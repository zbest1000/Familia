// What the widgets and Siri get, made from what the API said.

import { Glance, GlanceDoses, readGlanceFile } from "@familia/domain";
import { describe, expect, it } from "vitest";

import { makeAllergies, makeDoses, makeGlance, type Asked } from "../src/lib/glance/make";

import type { CheckIn, ComingDoses, EmergencyView } from "@familia/domain";

const asked: Asked = {
  turn: "5f0c1c9e-7a53-4c0e-9d0b-0d6a3f1b2c11",
  at: new Date("2027-01-04T09:00:00.000Z"),
  timeZone: "Europe/Madrid",
};
const med = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type State = ComingDoses["doses"][number]["state"];
const dose = (n: number, at: string, state: State = "open") => ({
  medicationId: med(n),
  at,
  state,
});
const coming = (...doses: ComingDoses["doses"]): ComingDoses => ({
  now: "2027-01-04T10:00",
  hasTimes: true,
  doses,
});

describe("dose times", () => {
  const some = coming(
    dose(3, "2027-01-05T08:00"),
    dose(1, "2027-01-04T08:00", "taken"),
    dose(2, "2027-01-04T08:00"),
    dose(1, "2027-01-04T13:00", "skipped"),
    dose(2, "2027-01-04T13:00", "taken"),
    dose(1, "2027-01-03T21:00", "taken"),
    dose(1, "2027-01-03T23:00"),
  );

  it("are counted by time, in order, and of yesterday only what is open", () => {
    expect(makeGlance(asked, { coming: some })).toEqual({
      v: 1,
      turn: asked.turn,
      writtenAt: "2027-01-04T09:00:00.000Z",
      freshUntil: "2027-01-05T09:00:00.000Z",
      timeZone: "Europe/Madrid",
      nextDose: {
        hasTimes: true,
        times: [
          { at: "2027-01-03T23:00", all: 1, open: 1 },
          { at: "2027-01-04T08:00", all: 2, open: 1 },
          { at: "2027-01-04T13:00", all: 2, open: 0 },
          { at: "2027-01-05T08:00", all: 1, open: 1 },
        ],
      },
    });
  });

  it("have the IDs that are open for Siri, and what the others say", () => {
    const made = makeDoses(asked, some);
    expect(made?.times.slice(1, 3)).toEqual([
      { at: "2027-01-04T08:00", all: 2, open: [med(2)], said: "taken" },
      { at: "2027-01-04T13:00", all: 2, open: [], said: "mixed" },
    ]);
    expect(readGlanceFile(GlanceDoses, JSON.stringify(made))).toEqual(made);
  });

  it("leave out whole days if there are too many, and are old where the last one ends", () => {
    const day = (date: string, many: number) =>
      Array.from({ length: many }, (_, n) =>
        dose(
          1,
          `${date}T${String(8 + Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`,
        ),
      );
    const made = makeGlance(asked, {
      coming: coming(...day("2027-01-04", 30), ...day("2027-01-05", 30), ...day("2027-01-06", 1)),
    });
    expect(made.nextDose?.times).toHaveLength(60);
    // The next midnight in Madrid that isn't covered is after these 24 hours.
    expect(made.freshUntil).toBe("2027-01-05T09:00:00.000Z");

    const less = makeGlance(asked, {
      coming: coming(...day("2027-01-04", 30), ...day("2027-01-05", 31)),
    });
    expect(less.nextDose?.times).toHaveLength(30);
    expect(less.freshUntil).toBe("2027-01-04T23:00:00.000Z");
    expect(readGlanceFile(Glance, JSON.stringify(less))).toEqual(less);

    // Not even one day fits. Then it says nothing, and not half of it.
    const none = { coming: coming(...day("2027-01-04", 61)) };
    expect(makeGlance(asked, none).nextDose).toBeUndefined();
    expect(makeDoses(asked, none.coming)).toBeNull();
  });
});

describe("the check-in", () => {
  const at = (scoredAt: string) => ({ scoredAt }) as CheckIn;
  it("has only the time of one of today, by the clock of the phone", () => {
    const saved = (one: CheckIn | null) => makeGlance(asked, { lastCheckIn: one }).checkIn;
    expect(saved(at("2027-01-04T07:10:00.000Z"))).toEqual({ savedAt: "2027-01-04T08:10" });
    // Already today in Madrid.
    expect(saved(at("2027-01-03T23:30:00.000Z"))).toEqual({ savedAt: "2027-01-04T00:30" });
    expect(saved(at("2027-01-03T22:30:00.000Z"))).toEqual({ savedAt: null });
    expect(saved(null)).toEqual({ savedAt: null });
  });
});

describe("the allergies", () => {
  const card = (...status: string[]) =>
    ({
      country: "GB",
      updatedAt: "2026-12-28T10:00:00.000Z",
      allergies: status.map((status, n) => ({ name: `Allergy ${n + 1}`, status })),
    }) as unknown as EmergencyView;
  const made = (one: EmergencyView, hasSensitiveAllergy = false) =>
    makeAllergies(asked, { card: one, hasSensitiveAllergy });

  it("are named, with the date of the card, for 30 days", () => {
    expect(made(card("active", "active"))).toEqual({
      names: ["Allergy 1", "Allergy 2"],
      count: 2,
      updatedInWords: "28 December 2026",
      updatedShort: "28 Dec 2026",
      until: "2027-02-03T09:00:00.000Z",
    });
  });

  it("are only counted if one is sensitive, or isn't simply there", () => {
    expect(made(card("active"), true)).toMatchObject({ names: null, count: 1 });
    expect(made(card("active", "resolved"))).toMatchObject({ names: null, count: 2 });
  });

  it("an empty list is an empty list", () => {
    expect(made(card())).toMatchObject({ names: [], count: 0 });
  });
});

it("nothing is there that wasn't given", () => {
  expect(Object.keys(makeGlance(asked, {})).sort()).toEqual(
    ["freshUntil", "timeZone", "turn", "v", "writtenAt"].sort(),
  );
});
