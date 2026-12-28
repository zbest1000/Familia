import { describe, expect, it } from "vitest";

import { addMonths, daysBetween, lastDayOf } from "../src/dates.js";
import { type Rule, RULES, rulesFor, schedule } from "../src/index.js";

import { aged, all, answered, doneOn, one, saved, TODAY } from "./support.js";

const female = answered({ sexAtBirth: "female", organs: ["cervix", "breasts"] });
const withSaved = (some: object, today = TODAY) =>
  all(aged(50, female), [saved("mammogram", some)], { today }).find(({ id }) => id === "mammogram");

describe("without a date", () => {
  it("is due, and never overdue", () => {
    expect(one("mammogram", aged(74, female))).toMatchObject({
      status: "due",
      next: null,
      done: [],
    });
  });
});

describe("near the date", () => {
  // Every two years, so the next one is on 2026-06-15.
  const on = (today: string) => withSaved({ done: [doneOn("2024-06-15")] }, today)?.status;

  it("is due from 60 days before until the day itself", () => {
    expect(daysBetween("2026-04-16", "2026-06-15")).toBe(60);
    expect(on("2026-04-15")).toBe("upcoming");
    expect(on("2026-04-16")).toBe("due");
    expect(on("2026-06-15")).toBe("due");
    expect(on("2026-06-16")).toBe("overdue");
  });

  it("comes up 180 days before", () => {
    expect(daysBetween("2025-12-17", "2026-06-15")).toBe(180);
    expect(on("2025-12-16")).toBe("up_to_date");
    expect(on("2025-12-17")).toBe("upcoming");
  });
});

describe("dates that are only partly known", () => {
  it("are due from the first day they can be, and late after the last", () => {
    const on = (today: string) => withSaved({ done: [doneOn("2024")] }, today);
    expect(on("2026-01-01")).toMatchObject({ status: "due", next: "2026-01-01" });
    expect(on("2026-12-31")?.status).toBe("due");
    expect(on("2027-01-01")?.status).toBe("overdue");
  });

  it("are sorted with the newest first", () => {
    const done = [doneOn("2019-03"), doneOn("2022"), doneOn("2022-05-01"), doneOn("2010-01-01")];
    expect(withSaved({ done })?.done.map(({ id }) => id)).toEqual([
      "2022",
      "2022-05-01",
      "2019-03",
      "2010-01-01",
    ]);
  });
});

it("counts a test that lasts longer than a later one", () => {
  const done = [doneOn("2020-01-01", "colonoscopy"), doneOn("2022-01-01", "fit")];
  expect(one("colorectal", aged(60), done)).toMatchObject({
    status: "up_to_date",
    next: "2030-01-01",
  });
});

it("has no next one after the age at which the rule ends", () => {
  expect(one("mammogram", aged(74, female), [doneOn("2026-01-01")])).toMatchObject({
    status: "up_to_date",
    next: null,
  });
});

it("counts one that was done before the age at which the rule starts", () => {
  // At 40, with the next one at 41. The rule starts at 45.
  expect(one("colorectal", aged(46), [doneOn("2020-06-15", "fit")]).status).toBe("overdue");
});

describe("what their doctor told them", () => {
  it("goes before the rule, as an interval", () => {
    const done = [doneOn("2025-12-15")];
    expect(withSaved({ done, intervalMonths: 6 })).toMatchObject({
      status: "due",
      next: "2026-06-15",
      nextFrom: "own_interval",
      ownIntervalMonths: 6,
    });
    expect(withSaved({ done, intervalMonths: 6 }, "2026-06-16")?.status).toBe("overdue");
    expect(withSaved({ intervalMonths: 6 })).toMatchObject({ status: "due", next: null });
  });

  it("goes before everything, as a date, until it was done", () => {
    const own = { nextOn: "2026-08-20", nextSetOn: "2026-06-01", intervalMonths: 6 };
    const from = (...done: string[]) => withSaved({ ...own, done: done.map((day) => doneOn(day)) });
    expect(from("2026-06-01")).toMatchObject({ next: "2026-08-20", nextFrom: "own_date" });
    expect(from("2026-06")?.nextFrom).toBe("own_date");
    // Early, but after they were given the date.
    expect(from("2026-06-02")).toMatchObject({ next: "2026-12-02", nextFrom: "own_interval" });
    // Set and done on the same day.
    const sameDay = { nextOn: TODAY, nextSetOn: TODAY, done: [doneOn(TODAY)] };
    expect(withSaved(sameDay)).toMatchObject({ next: "2028-06-15", nextFrom: "rule" });
  });

  it("is over once its day has passed, if a partly known date may be the one it was for", () => {
    const from = (nextOn: string, nextSetOn: string, done: string) =>
      withSaved({ nextOn, nextSetOn, done: [doneOn(done)] });
    for (const own of [
      from("2026-06-10", "2026-02-01", "2026"),
      from("2026-06-12", "2026-06-02", "2026-06"),
      from("2026-06-10", "2026-02-01", "2026-05"),
    ]) {
      expect(own).toMatchObject({ status: "up_to_date", nextFrom: "rule" });
    }
    // It can't be the one: it was over before they were given the date.
    for (const done of ["2025", "2026-01", "2026-02-01"]) {
      expect(from("2026-06-10", "2026-02-01", done)).toMatchObject({
        status: "overdue",
        nextFrom: "own_date",
      });
    }
    // They set it with the date "2026", so only another one can be the one it was for.
    const own = { nextOn: "2026-06-10", nextSetOn: "2026-12-31" };
    expect(withSaved({ ...own, done: [doneOn("2026")] })?.status).toBe("overdue");
    const both = [doneOn("2026"), doneOn("2026-06")];
    expect(withSaved({ ...own, done: both })?.nextFrom).toBe("rule");
    // On the day itself, it still stands.
    expect(from(TODAY, "2026-02-01", "2026")).toMatchObject({ status: "due", next: TODAY });
  });

  it("also counts for one that the rule doesn't suggest", () => {
    const [checkup] = all(aged(30, female), [
      saved("mammogram", { nextOn: TODAY, nextSetOn: TODAY }),
    ]).filter(({ id }) => id === "mammogram");
    expect(checkup).toMatchObject({ status: "due", nextFrom: "own_date" });
    expect(checkup?.reasons).toEqual([{ fact: "age", outcome: "no", value: 30, from: 40, to: 74 }]);
  });
});

describe("a history of cancer", () => {
  const status = (values: object, relatives: ("breast" | "ovarian" | "colorectal")[] = []) =>
    Object.fromEntries(
      all(aged(35, { ...female, ...answered({ ...values }) }, { relatives })).map((c) => [c.id, c]),
    );

  it("makes it a question for their doctor, at any age", () => {
    for (const values of [{ hadCancer: { had: true } }, { riskGene: { has: true } }]) {
      const found = status(values);
      for (const id of ["cervical", "mammogram", "colorectal"]) {
        expect(found[id]).toMatchObject({
          status: "discuss",
          every: null,
          reasons: [{ fact: "cancer_history", outcome: "ask" }],
        });
      }
      expect(found.blood_pressure?.status).toBe("due");
    }
  });

  it("asks for what is missing first, as the rule may not be for them at all", () => {
    const find = (id: string, answers: object) =>
      all(aged(30, { ...answered({ hadCancer: { had: true } }), ...answers })).find(
        (checkup) => checkup.id === id,
      );
    const cancer = { fact: "cancer_history", outcome: "ask" };
    expect(find("prostate", answered({ sexAtBirth: "female" }))).toMatchObject({
      status: "needs_info",
      reasons: [cancer],
      missing: [{ fact: "prostate", answer: "not_answered" }],
    });
    expect(find("lung", {})).toMatchObject({
      status: "needs_info",
      missing: [
        { fact: "pack_years", answer: "not_answered" },
        { fact: "smokes_or_stopped", answer: "not_answered" },
      ],
    });
    const declined = { organs: { state: "declined", at: "2026-01-01T00:00:00.000Z" } };
    expect(find("prostate", declined)).toMatchObject({
      status: "needs_info",
      missing: [{ fact: "prostate", answer: "declined" }],
    });
    // With the answers, it is a question for their doctor, or not for them.
    expect(find("prostate", answered({ organs: ["prostate"] }))?.status).toBe("discuss");
    expect(find("prostate", answered({ organs: ["cervix"] }))?.status).toBe("not_applicable");
  });

  it("goes by the kind of cancer for a relative", () => {
    expect(status({}, ["breast"]).mammogram?.status).toBe("discuss");
    expect(status({}, ["ovarian"]).mammogram?.status).toBe("discuss");
    expect(status({}, ["breast"]).colorectal?.status).toBe("not_applicable");
    expect(status({}, ["colorectal"]).colorectal?.status).toBe("discuss");
    expect(status({}, ["colorectal"]).mammogram?.status).toBe("not_applicable");
  });

  it("changes nothing if they said no, and never for a part that they don't have", () => {
    const no = status({ hadCancer: { had: false }, riskGene: { has: false } });
    expect(no.cervical?.status).toBe("due");
    expect(status({ hadCancer: { had: true }, organs: ["breasts"] }).cervical?.status).toBe(
      "not_applicable",
    );
  });
});

describe("what is shown", () => {
  const own = { ...saved("dental", { done: [doneOn("2025")] }), id: "x", rule: null, name: "Skin" };

  it("has the sexual health section only for those who chose it", () => {
    const input = {
      today: TODAY,
      person: aged(30),
      saved: [saved("hiv", { done: [doneOn("2020")] })],
    };
    for (const rules of [RULES, null]) {
      const off = schedule({ ...input, rules, showsSexualHealth: false });
      expect(off.filter(({ section }) => section === "sexual")).toEqual([]);
      const on = schedule({ ...input, rules, showsSexualHealth: true });
      expect(on.find(({ id }) => id === "hiv")).toMatchObject({
        isSensitive: true,
        section: "sexual",
      });
    }
  });

  it("is only what they said themselves, without suggestions", () => {
    const records = [saved("mammogram", { done: [doneOn("2010")] }), saved("dental"), own];
    const list = all(aged(50, female), records, { rules: null });
    expect(list).toMatchObject([
      { id: "mammogram", status: "no_schedule", reasons: [], sources: [], every: null },
      { id: "x", name: "Skin", status: "no_schedule", section: "own" },
    ]);
  });

  it("gives one that they added a status only by their own words", () => {
    const [checkup] = all(aged(50), [{ ...own, intervalMonths: 12 }], { rules: null });
    expect(checkup).toMatchObject({ status: "due", next: "2026-01-01", nextFrom: "own_interval" });
  });

  it("changes nothing of what it was given", () => {
    const records = [saved("dental", { done: [doneOn("2010"), doneOn("2020")] })];
    const before = structuredClone(records);
    expect(all(aged(50), records)).toEqual(all(aged(50), records));
    expect(records).toEqual(before);
  });
});

describe("which rules may be shown", () => {
  const reviewed = RULES.slice(0, 2).map(
    (rule): Rule => ({ ...rule, review: { by: "Dr. A", on: "2027-01-01" } }),
  );
  const mixed = [...reviewed, ...RULES.slice(2)];

  it("shows none that no doctor has reviewed, but in a test version", () => {
    const us = (isTestVersion: boolean, rules = RULES) =>
      rulesFor({ country: "US", isTestVersion, rules });
    expect(us(false)).toEqual({ suggestions: "not_reviewed", rules: null });
    expect(us(true)).toEqual({ suggestions: "shown", rules: RULES });
    expect(us(false, mixed)).toEqual({ suggestions: "shown", rules: reviewed });
  });

  it("says of each one whether a doctor has reviewed it", () => {
    const list = all(aged(50), [], { rules: mixed });
    expect(list.filter(({ isReviewed }) => isReviewed).map(({ id }) => id)).toEqual(
      reviewed.map(({ id }) => id),
    );
  });

  it.each(["FR", "MX", null])("shows none in %s", (country) => {
    expect(rulesFor({ country, isTestVersion: true })).toEqual({
      suggestions: "other_country",
      rules: null,
    });
  });
});

describe("dates", () => {
  it("adds months, and stays in the month", () => {
    expect(addMonths("2024-02-29", 12)).toBe("2025-02-28");
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2023-12-31", 2)).toBe("2024-02-29");
    expect(addMonths("2023-08-31", 120)).toBe("2033-08-31");
  });

  it("knows the last day of a year and a month", () => {
    expect(lastDayOf("2024")).toBe("2024-12-31");
    expect(lastDayOf("2024-02")).toBe("2024-02-29");
    expect(lastDayOf("2024-12")).toBe("2024-12-31");
    expect(lastDayOf("2024-02-03")).toBe("2024-02-03");
  });
});
