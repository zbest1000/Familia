// What the app says about who can see someone's records. They can share them in their families,
// and show them to a doctor, so no text may say that nobody ever sees them.

import { describe, expect, it } from "vitest";

import { type CopyKey, en, t } from "../src/index.js";

const HOME: CopyKey[] = ["home.intro", "teen.home.intro"];
const NO_FAMILY: CopyKey[] = ["home.intro.noFamily", "teen.home.intro.noFamily"];
/** The same on every site, so without a word that only families need. */
const TEEN: CopyKey[] = [
  ...(["teen.mine.guardian.sees", "teen.mine.teen.sees"] as const),
  ...(["teen.confirm.youSee.not", "teen.wait.sees.not"] as const),
];

describe("who can see the records", () => {
  it.each(HOME)("%s: nobody unless they share them", (key) => {
    expect(t("en", key)).toMatch(/^Nobody else .* unless you choose to share them\./);
  });

  it.each([...HOME, ...NO_FAMILY])("%s: a doctor only what they are shown", (key) => {
    expect(t("en", key)).toMatch(/A doctor sees only what you show them, through a link that you/);
  });

  it.each(TEEN)("%s: what is private can be shown by choice", (key) => {
    expect(t("en", key)).toMatch(/unless (you|they) choose to show it to (someone|them)\./);
  });

  it.each([...NO_FAMILY, ...TEEN])("%s: nothing about families", (key) => {
    expect(t("en", key)).not.toMatch(/famil|relative|shar(e|ing)/i);
  });

  it("no text says that nobody else can see the records, without more", () => {
    const flat = /nobody else (in the app )?can see your (health )?records\.(?! A doctor)/i;
    expect(Object.entries(en).filter(([, text]) => flat.test(text))).toEqual([]);
  });
});

it("the timeline says where the name of a sensitive record is, on the website and the phone", () => {
  // On the phone, opening it is not enough: they also press Show.
  expect(t("en", "timeline.sensitiveHint")).toMatch(/name doesn't show here, only on its own page/);
  expect(t("en", "timeline.sensitiveHint")).not.toMatch(/when you open it/);
});
