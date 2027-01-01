import { NO_DATE, RECORD_KINDS, TEXT_LIMITS } from "@familia/domain";
import { describe, expect, it } from "vitest";

import {
  catchUp,
  formOf,
  problemOf,
  problemOfText,
  RECORD_FIELDS,
  type RecordDraft,
  type SavedRecord,
  saysTheSame,
  switchOf,
  toSend,
  withFieldOf,
} from "../src/index";

const saved = (some: object = {}): SavedRecord =>
  ({
    ...{ id: "1", source: "manual", status: "active", sensitivity: "standard" },
    ...{ createdAt: "2026-01-02T10:00:00.000Z", updatedAt: "2026-01-02T10:00:00.000Z" },
    ...{ changedByUser: false, name: "Asthma", severity: "mild", onset: null, notes: null },
    ...some,
  }) as SavedRecord;
const typed = (form: ReturnType<typeof formOf>, texts: Record<string, string>) => ({
  ...form,
  texts: { ...form.texts, ...texts },
});
const EMPTY = formOf("conditions", null);

describe("a new record", () => {
  it.each(RECORD_KINDS)(
    "of the kind %s asks for one thing first, and nothing is chosen",
    (kind) => {
      const empty = formOf(kind, null);
      expect(Object.values(empty.texts).every((text) => text === "")).toBe(true);
      expect(Object.values(empty.dates).every((date) => date === NO_DATE)).toBe(true);
      expect(problemOf(kind, empty, empty)?.id).toBe(RECORD_FIELDS[kind][0]?.name);
    },
  );

  it("sends only what was said, and that nobody said the status", () => {
    const form = typed(EMPTY, { name: "  Asthma " });
    expect(problemOf("conditions", form, EMPTY)).toBeNull();
    expect(toSend("conditions", form, null)).toEqual({
      name: "Asthma",
      status: "unknown",
      sensitivity: "standard",
    });
  });

  it("is not refused by the API for its length without a word", () => {
    const form = typed(EMPTY, { name: "a".repeat(TEXT_LIMITS.conditionName + 1) });
    expect(problemOf("conditions", form, EMPTY)).toMatchObject({ id: "name" });
    expect(problemOfText({ label: "Title (optional)", value: "abc", limit: 2 })).toMatch(
      /^"Title" /,
    );
    expect(problemOfText({ label: "Name", value: " ", limit: 2, needed: "Write it" })).toBe(
      "Write it",
    );
  });
});

it("names the part of a date that can't be right", () => {
  const form = { ...typed(EMPTY, { name: "Asthma" }), dates: { ...EMPTY.dates } };
  const withOnset = (onset: object) => ({
    ...form,
    dates: { ...form.dates, onset: { ...NO_DATE, ...onset } },
  });
  const onset = (some: object) => problemOf("conditions", withOnset(some), EMPTY);
  expect(onset({ month: "3" })?.id).toBe("onset-year");
  expect(onset({ year: "2199" })?.message).toContain("still to come");
  expect(onset({ year: "2019" })).toBeNull();
});

it("a saved record: only what was changed is sent, and null takes something out", () => {
  const record = saved({ notes: "Old" });
  const form = typed(formOf("conditions", record), { notes: "", severity: "severe" });
  expect(toSend("conditions", form, record)).toEqual({
    severity: "severe",
    notes: null,
    sensitivity: "standard",
  });
});

it("the word list turns the switch on for new words, until the person uses it", () => {
  const form = typed(EMPTY, { name: "HIV" });
  expect(switchOf(form, EMPTY)).toEqual({ on: true, suggested: true });
  expect(switchOf({ ...form, chosen: true }, EMPTY)).toEqual({ on: false, suggested: false });
  // They have seen it with that word.
  const old = formOf("conditions", saved({ name: "HIV" }));
  expect(switchOf(old, old)).toEqual({ on: false, suggested: false });
});

describe("a record that was changed somewhere else", () => {
  const before = saved();
  const base = formOf("conditions", before);
  const draft = (texts: Record<string, string>): RecordDraft => ({
    form: typed(base, texts),
    base,
    since: before.updatedAt,
  });
  const now = saved({ severity: "severe", notes: "New", updatedAt: "2026-02-03T10:00:00.000Z" });
  const nowSaved = formOf("conditions", now);

  it("keeps their changes, and shows the rest as it is there", () => {
    const { form, clashes } = catchUp("conditions", draft({ name: "Hay fever" }), now, nowSaved);
    expect(form.texts).toMatchObject({ name: "Hay fever", severity: "severe", notes: "New" });
    expect(clashes).toEqual([]);
  });

  it("asks where both changed the same thing, and takes the one that they choose", () => {
    const { form, clashes } = catchUp("conditions", draft({ severity: "moderate" }), now, nowSaved);
    expect(clashes).toEqual(["severity"]);
    expect(form.texts.severity).toBe("moderate");
    expect(withFieldOf(form, nowSaved, "severity").texts.severity).toBe("severe");
  });

  it("has nothing to ask if both changed it to the same", () => {
    const { form, clashes } = catchUp(
      "conditions",
      draft({ severity: "severe", notes: "New" }),
      now,
      nowSaved,
    );
    expect(clashes).toEqual([]);
    expect(saysTheSame("conditions", form, nowSaved)).toBe(true);
  });
});

describe("the end of a visit", () => {
  const EMPTY_VISIT = formOf("visits", null);
  const DAY = { ...NO_DATE, year: "2026", month: "3", day: "4", clock: "24" as const };
  const visit = (start: object, end: object) => ({
    ...EMPTY_VISIT,
    texts: { ...EMPTY_VISIT.texts, type: "specialist" },
    dates: {
      ...EMPTY_VISIT.dates,
      startTime: { ...DAY, hour: "10", minute: "30", ...start },
      endTime: { ...DAY, hour: "11", minute: "0", ...end },
    },
  });
  const wrongIn = (start: object, end: object) =>
    problemOf("visits", visit(start, end), EMPTY_VISIT)?.id ?? null;

  it("that is before its start leads to the part that is wrong: the date, or on one day the hour", () => {
    expect(wrongIn({}, {})).toBeNull();
    expect(wrongIn({}, { hour: "9" })).toBe("endTime-hour");
    expect(wrongIn({}, { hour: "10", minute: "15" })).toBe("endTime-hour");
    expect(wrongIn({}, { day: "3" })).toBe("endTime-year");
  });
});
