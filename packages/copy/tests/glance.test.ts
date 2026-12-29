// What other people can see and hear: widgets, the watch and Siri. See section 2.3 of
// docs/superpowers/specs/2026-12-30-widgets-watch-siri-design.md.

import { expect, it } from "vitest";

import { en } from "../src/index.js";

const outside = Object.entries(en).filter(([key]) => /^(widget|watch|siri|phone\.out)\./.test(key));

it("there are words for each of them", () => {
  for (const start of ["widget.", "watch.", "siri.", "phone.out."]) {
    expect(outside.some(([key]) => key.startsWith(start))).toBe(true);
  }
});

it("no dose is called missed or late, and nobody is praised or hurried", () => {
  const never =
    /\b(miss(ed)?|late|overdue|forgot\w*|streak|score|well done|great|good job|hurry)\b|%/i;
  // The place in a text where the answer to a question goes.
  const said = outside.map(([key, text]) => [key, text.replaceAll("{score}", "")] as const);
  expect(said.filter(([, text]) => never.test(text))).toEqual([]);
});

it("no text on them asks anyone to sign in beside their name or email", () => {
  const named = outside.filter(
    ([, text]) => /sign in/i.test(text) && /\{(name|email)\}/.test(text),
  );
  expect(named).toEqual([]);
});

it("no text has a place for the name of a medicine", () => {
  // Only the time and how many: a name has no place in any of the texts.
  const places = outside.flatMap(([, text]) =>
    [...text.matchAll(/\{(\w+)\}/g)].map(([, one]) => one),
  );
  // `names` are the allergies, which have a switch of their own.
  expect(new Set(places)).not.toContain("name");
  expect(new Set(places)).not.toContain("medication");
});

it("the page says who can see it, and that a card can't be opened on a locked phone", () => {
  expect(en["phone.out.whoSees"]).toMatch(/also while it is locked/);
  for (const key of ["phone.out.emergency.about", "phone.out.emergency.about.android"] as const) {
    expect(en[key]).toMatch(/^Nobody can open the card on a locked phone\./);
  }
});
