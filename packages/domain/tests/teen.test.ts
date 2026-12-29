import { describe, expect, it } from "vitest";

import { RelationshipType } from "../src/family.js";
import {
  ageGroup,
  GUARDIAN_ALWAYS_SEES,
  GuardianRelationship,
  RELATIONSHIP_BACK,
  TEEN_AGES,
  TEEN_COUNTRIES,
  TEEN_RULES_ARE_REVIEWED,
  teenMay,
  teensCanSignUp,
} from "../src/teen.js";

const noon = (day: string) => new Date(`${day}T12:00:00Z`);

describe("ageGroup", () => {
  it.each([
    ["the day before 13", "2013-06-15", "2026-06-14", "too_young"],
    ["the 13th birthday", "2013-06-15", "2026-06-15", "teen"],
    ["the day before 18", "2008-06-15", "2026-06-14", "teen"],
    ["the 18th birthday", "2008-06-15", "2026-06-15", "adult"],
    ["the first day of a year", "2008-01-01", "2026-01-01", "adult"],
    ["the last day of a year", "2008-12-31", "2026-12-30", "teen"],
    ["the day of birth", "2026-06-15", "2026-06-15", "too_young"],
    // Born on 29 February: a year older on that day in a leap year, or else on 1 March.
    ["a leap day, 18 on 28 February", "2008-02-29", "2026-02-28", "teen"],
    ["a leap day, 18 on 1 March", "2008-02-29", "2026-03-01", "adult"],
    ["a leap day, 13 on 28 February", "2012-02-29", "2025-02-28", "too_young"],
    ["a leap day, 13 on 1 March", "2012-02-29", "2025-03-01", "teen"],
    ["a birthday on 29 February of a leap year", "2010-02-28", "2028-02-29", "adult"],
  ])("%s", (_, born, today, group) => {
    expect(ageGroup(born, "UTC", noon(today))).toBe(group);
  });

  // 3 in the morning in UTC is still the evening before in Los Angeles, and 11 in the morning
  // is the next day already on Kiritimati, 14 hours ahead.
  it.each([
    ["2026-06-15T03:00:00Z", "UTC", "2008-06-15", "adult"],
    ["2026-06-15T03:00:00Z", "America/Los_Angeles", "2008-06-15", "teen"],
    ["2026-06-15T07:00:00Z", "America/Los_Angeles", "2008-06-15", "adult"],
    ["2026-06-15T11:00:00Z", "Pacific/Kiritimati", "2008-06-16", "adult"],
    ["2026-06-15T09:59:00Z", "Pacific/Kiritimati", "2008-06-16", "teen"],
    ["2026-06-15T03:00:00Z", "America/Los_Angeles", "2013-06-15", "too_young"],
    // The night in which clocks change is a night like any other.
    ["2026-03-08T07:59:00Z", "America/Los_Angeles", "2008-03-08", "teen"],
    ["2026-03-08T08:00:00Z", "America/Los_Angeles", "2008-03-08", "adult"],
    // In UTC if the zone is not known, or is an offset, with which a day could be won.
    ["2026-06-15T23:00:00Z", null, "2008-06-16", "teen"],
    ["2026-06-15T23:00:00Z", "Atlantis/Capital", "2008-06-16", "teen"],
    ["2026-06-15T23:00:00Z", "+23:59", "2008-06-16", "teen"],
  ])("at %s in %s, someone born on %3$s", (now, zone, born, group) => {
    expect(ageGroup(born, zone, new Date(now))).toBe(group);
  });
});

it("has the ages in one place, and says that no lawyer has checked them", () => {
  expect(TEEN_AGES).toEqual({ from: 13, adult: 18 });
  expect(TEEN_RULES_ARE_REVIEWED).toBe(false);
});

it("lets teens sign up only in the test version, and only in some countries", () => {
  expect(TEEN_COUNTRIES).toEqual(["US"]);
  expect(teensCanSignUp("US", { testersOnly: true })).toBe(true);
  expect(teensCanSignUp("US", { testersOnly: false })).toBe(false);
  expect(teensCanSignUp("DE", { testersOnly: true })).toBe(false);
});

it("decides what is off for teens", () => {
  expect(teenMay("connect_health_system")).toBe(false);
  expect(teenMay("emergency_code")).toBe(true);
  expect(teenMay("pregnancy")).toBe(true);
  expect(teenMay("period_calendar")).toBe(true);
});

it("shows a guardian three things and no more", () => {
  expect(GUARDIAN_ALWAYS_SEES).toEqual(["name", "age", "emergency_card"]);
});

it("has the relationships that families have", () => {
  for (const relationship of GuardianRelationship.options) {
    expect(RelationshipType.options).toContain(relationship);
    expect(RelationshipType.options).toContain(
      RELATIONSHIP_BACK[relationship as GuardianRelationship],
    );
  }
});
