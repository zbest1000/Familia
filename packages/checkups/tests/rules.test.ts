// Every edge of every rule: the last age on this side and the first on the other, and the
// same for what else decides.

import { CheckupRuleId } from "@familia/domain";
import { describe, expect, it } from "vitest";

import { RULES } from "../src/index.js";

import { aged, answered, doneOn, measured, one, TODAY } from "./support.js";

import type { Person } from "../src/index.js";

const female = answered({
  sexAtBirth: "female",
  organs: ["cervix", "uterus", "ovaries", "breasts"],
});
const male = answered({ sexAtBirth: "male", organs: ["prostate"] });
const smoker = answered({ smoking: { status: "current", perDay: 20, years: 20 } });
const heavy = measured(170, 90);
const active = { isSexuallyActive: true, hasHigherChance: true };

/** Someone who has all that the rule needs, besides the age. */
const FITS: Record<CheckupRuleId, (age: number) => Person> = {
  blood_pressure: (age) => aged(age),
  cervical: (age) => aged(age, female),
  mammogram: (age) => aged(age, female),
  colorectal: (age) => aged(age),
  lung: (age) => aged(age, smoker),
  prostate: (age) => aged(age, male),
  diabetes: (age) => aged(age, heavy),
  bone_density: (age) => aged(age, female),
  aortic_aneurysm: (age) => aged(age, { ...male, ...smoker }),
  eye_exam: (age) => aged(age),
  dental: (age) => aged(age),
  hiv: (age) => aged(age),
  hepatitis_c: (age) => aged(age),
  chlamydia_gonorrhea: (age) => aged(age, female, active),
  chlamydia_gonorrhea_older: (age) => aged(age, female, active),
  syphilis: (age) => aged(age, {}, active),
  hiv_regular: (age) => aged(age, {}, active),
};

describe("the data", () => {
  it("has each rule once, and none without a source", () => {
    expect(RULES.map(({ id }) => id)).toEqual(CheckupRuleId.options);
    for (const { id, sources } of RULES) {
      expect(sources.length, id).toBeGreaterThan(0);
      for (const { url, date, title, organization } of sources) {
        expect(url).toMatch(/^https:\/\//);
        expect(date).toMatch(/^\d{4}(-\d\d-\d\d)?$/);
        expect(title && organization).toBeTruthy();
      }
    }
  });

  it("says of no rule that a doctor has reviewed it", () => {
    // Once one has, name the doctor and the day in the rule, and list the rule here.
    expect(RULES.filter(({ review }) => review !== null).map(({ id }) => id)).toEqual([]);
  });

  it("has a time for every age at which a rule applies, without gaps or overlaps", () => {
    for (const { id, ages, every } of RULES) {
      if (typeof every === "string") continue;
      expect(every[0]?.ages.from, id).toBe(ages.from);
      expect(every.at(-1)?.ages.to, id).toBe(ages.to);
      every
        .slice(1)
        .forEach((band, i) => expect(band.ages.from, id).toBe((every[i]?.ages.to ?? 0) + 1));
    }
  });
});

describe("ages, both included", () => {
  it.each<[CheckupRuleId, number | null, number | null]>([
    ["blood_pressure", 18, null],
    ["cervical", 21, 65],
    ["mammogram", 40, 74],
    ["colorectal", 45, 75],
    ["lung", 50, 80],
    ["prostate", 55, 69],
    ["diabetes", 35, 70],
    ["bone_density", 65, null],
    ["aortic_aneurysm", 65, 75],
    ["eye_exam", 18, null],
    ["dental", 18, null],
    ["hiv", 15, 65],
    ["hepatitis_c", 18, 79],
    ["chlamydia_gonorrhea", null, 24],
    ["chlamydia_gonorrhea_older", 25, null],
    ["syphilis", null, null],
    ["hiv_regular", null, null],
  ])("%s: from %s to %s", (id, from, to) => {
    const wanted = ["prostate", "chlamydia_gonorrhea_older", "syphilis", "hiv_regular"].includes(id)
      ? "discuss"
      : "due";
    const statusAt = (age: number) => one(id, FITS[id](age)).status;
    expect(statusAt(from ?? 18)).toBe(wanted);
    expect(statusAt(to ?? 110)).toBe(wanted);
    if (from !== null) expect(statusAt(from - 1)).toBe("not_applicable");
    if (to !== null) expect(statusAt(to + 1)).toBe("not_applicable");
  });

  it("changes on the birthday, not a day before", () => {
    const person = { ...aged(45), dateOfBirth: "1981-06-16" };
    expect(one("colorectal", person).status).toBe("not_applicable");
    expect(one("colorectal", person, [], "2026-06-16").status).toBe("due");
  });
});

describe("the time until the next one", () => {
  // Done on 2020-01-31: the first and the last month in which the next one is right.
  it.each<[CheckupRuleId, number, ReturnType<typeof doneOn>["test"], string, string | null]>([
    ["blood_pressure", 39, null, "2023-01-31", "2025-01-31"],
    ["blood_pressure", 40, null, "2021-01-31", "2021-01-31"],
    ["cervical", 29, null, "2023-01-31", "2023-01-31"],
    ["cervical", 29, "hpv", "2023-01-31", "2023-01-31"], // no longer time before 30
    ["cervical", 30, null, "2023-01-31", "2025-01-31"],
    ["cervical", 30, "cytology", "2023-01-31", "2023-01-31"],
    ["cervical", 30, "hpv", "2025-01-31", "2025-01-31"],
    ["cervical", 30, "cotest", "2025-01-31", "2025-01-31"],
    ["mammogram", 50, null, "2022-01-31", "2022-01-31"],
    ["colorectal", 50, null, "2021-01-31", "2030-01-31"],
    ["colorectal", 50, "fit", "2021-01-31", "2021-01-31"],
    ["colorectal", 50, "gfobt", "2021-01-31", "2021-01-31"],
    ["colorectal", 50, "stool_dna", "2021-01-31", "2023-01-31"],
    ["colorectal", 50, "colonoscopy", "2030-01-31", "2030-01-31"],
    ["colorectal", 50, "ct_colonography", "2025-01-31", "2025-01-31"],
    ["colorectal", 50, "sigmoidoscopy", "2025-01-31", "2025-01-31"],
    ["lung", 60, null, "2021-01-31", "2021-01-31"],
    ["diabetes", 50, null, "2023-01-31", "2023-01-31"],
    ["eye_exam", 39, null, "2025-01-31", "2030-01-31"],
    ["eye_exam", 40, null, "2022-01-31", "2024-01-31"],
    ["eye_exam", 54, null, "2022-01-31", "2024-01-31"],
    ["eye_exam", 55, null, "2021-01-31", "2023-01-31"],
    ["eye_exam", 64, null, "2021-01-31", "2023-01-31"],
    ["eye_exam", 65, null, "2021-01-31", "2022-01-31"],
    ["dental", 50, null, "2021-01-31", null],
    ["chlamydia_gonorrhea", 24, null, "2021-01-31", "2021-01-31"],
  ])("%s at %s, %s: %s to %s", (id, age, test, first, last) => {
    const on = (today: string) => {
      // The age stays, whatever day it is.
      const person = { ...FITS[id](age), dateOfBirth: `${Number(today.slice(0, 4)) - age}-01-01` };
      return one(id, person, [doneOn("2020-01-31", test)], today);
    };
    expect(on(first)).toMatchObject({ status: "due", next: first, nextFrom: "rule" });
    if (last === null) return expect(on("2060-01-01").status).toBe("due");
    expect(on(last).status).toBe("due");
    expect(on(last.replace("-01-31", "-02-01")).status).toBe("overdue");
  });

  it.each<[CheckupRuleId, number]>([
    ["bone_density", 80],
    ["aortic_aneurysm", 70],
    ["hiv", 40],
    ["hepatitis_c", 40],
  ])("%s: none after the first", (id, age) => {
    expect(one(id, FITS[id](age), [doneOn("1990")])).toMatchObject({
      status: "up_to_date",
      next: null,
    });
  });
});

describe("smoking", () => {
  const smoked = (perDay: unknown, years: unknown, more: object = { status: "current" }) =>
    one("lung", aged(60, answered({ smoking: { perDay, years, ...more } }))).status;
  const stopped = (value: string) =>
    smoked(20, 30, { status: "former", stopped: { value, precision: "day" } });

  it("counts 20 pack-years, in any mix", () => {
    expect(smoked(20, 20)).toBe("due");
    expect(smoked(20, 19)).toBe("not_applicable");
    expect(smoked(19, 20)).toBe("not_applicable");
    expect(smoked(10, 40)).toBe("due");
    expect(smoked(10, 39)).toBe("not_applicable");
    expect(smoked(40, 10)).toBe("due");
  });

  it("ends 15 years after they stopped", () => {
    expect(TODAY).toBe("2026-06-15");
    expect(stopped("2011-06-15")).toBe("due");
    expect(stopped("2011-06-14")).toBe("not_applicable");
    // Of a year or month only, it can have been the last day.
    expect(stopped("2011")).toBe("due");
    expect(stopped("2010")).toBe("not_applicable");
    expect(stopped("2011-06")).toBe("due");
    expect(stopped("2011-05")).toBe("not_applicable");
  });

  it("asks for what is missing", () => {
    const missing = (smoking: object) =>
      one("lung", aged(60, answered({ smoking }))).missing.map(({ fact, answer }) => [
        fact,
        answer,
      ]);
    expect(missing({ status: "current", years: 10 })).toEqual([["pack_years", "not_answered"]]);
    expect(missing({ status: "former", perDay: "unknown", years: 9, stopped: "declined" })).toEqual(
      [
        ["pack_years", "unknown"],
        ["smokes_or_stopped", "declined"],
      ],
    );
    expect(one("lung", aged(60, answered({ smoking: { status: "never" } }))).status).toBe(
      "not_applicable",
    );
  });

  it("looks for an aneurysm only in men who ever smoked", () => {
    const status = (sexAtBirth: string, smoking: string) =>
      one("aortic_aneurysm", aged(70, answered({ sexAtBirth, smoking: { status: smoking } })))
        .status;
    expect(status("male", "former")).toBe("due");
    expect(status("male", "current")).toBe("due");
    expect(status("male", "never")).toBe("not_applicable");
    expect(status("female", "current")).toBe("not_applicable");
  });
});

describe("other answers", () => {
  it("counts a body mass index of 25 and more", () => {
    // 200 cm and 100 kg are exactly 25.
    expect(one("diabetes", aged(50, measured(200, 100))).status).toBe("due");
    expect(one("diabetes", aged(50, measured(200, 99))).status).toBe("not_applicable");
    expect(one("diabetes", aged(50)).status).toBe("needs_info");
    // Exactly 25 too, though 64 / 1.6 ** 2 is a bit less for a computer.
    expect(one("diabetes", aged(50, measured(160, 64))).status).toBe("due");
  });

  it("doesn't round a body mass index up to 25, nor say that it is 25", () => {
    // 24.98 and 25.02.
    const below = one("diabetes", aged(50, measured(170, 72.2)));
    expect(below).toMatchObject({
      status: "not_applicable",
      reasons: [{ fact: "bmi", outcome: "no", value: 24.98 }],
    });
    const above = one("diabetes", aged(50, measured(170, 72.3)));
    expect(above.status).toBe("due");
    expect(above.reasons).toContainEqual({ fact: "bmi", outcome: "yes", value: 25 });
  });

  it("gives an age as a reason only where the rule has a limit", () => {
    const facts = (id: CheckupRuleId, age: number) =>
      one(id, FITS[id](age)).reasons.map(({ fact }) => fact);
    expect(facts("syphilis", 30)).toEqual(["higher_chance"]);
    expect(facts("hiv_regular", 30)).toEqual(["higher_chance"]);
    expect(facts("chlamydia_gonorrhea", 20)).toContain("age");
    expect(facts("dental", 30)).toEqual(["age"]);
  });

  it("needs breasts and female at birth for a mammogram, and a cervix for its screening", () => {
    const person = (sexAtBirth: string, organs: string[]) =>
      aged(50, answered({ sexAtBirth, organs }));
    expect(one("mammogram", person("female", ["breasts"])).status).toBe("due");
    expect(one("mammogram", person("female", ["cervix"])).status).toBe("not_applicable");
    expect(one("mammogram", person("male", ["breasts"])).status).toBe("not_applicable");
    expect(one("mammogram", person("intersex", ["breasts"])).status).toBe("discuss");
    expect(one("cervical", person("male", ["cervix"])).status).toBe("due");
    expect(one("cervical", person("female", ["breasts"])).status).toBe("not_applicable");
  });

  it("goes by what they said about sexual health, and nothing else", () => {
    const status = (
      id: CheckupRuleId,
      isSexuallyActive: boolean | null,
      hasHigherChance: boolean | null,
    ) =>
      one(
        id,
        aged(id === "chlamydia_gonorrhea" ? 22 : 30, female, { isSexuallyActive, hasHigherChance }),
      ).status;
    expect(status("chlamydia_gonorrhea", true, null)).toBe("due");
    expect(status("chlamydia_gonorrhea", false, null)).toBe("not_applicable");
    expect(status("chlamydia_gonorrhea", null, null)).toBe("needs_info");
    expect(status("chlamydia_gonorrhea_older", true, false)).toBe("not_applicable");
    expect(status("syphilis", null, true)).toBe("discuss");
    expect(status("syphilis", null, false)).toBe("not_applicable");
    expect(status("syphilis", null, null)).toBe("needs_info");
  });
});
