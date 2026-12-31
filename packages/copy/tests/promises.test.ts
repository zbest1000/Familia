// The link in the email that the second step is on turns it off again. It works for
// a week, for anyone who can read that email.

import { expect, it } from "vitest";

import { en, LEGAL, t } from "../src/index.js";

it("no text promises more of the second step than it does in its first week", () => {
  const promises = Object.entries(en).filter(
    ([key, text]) =>
      !key.startsWith("permission.") &&
      /\bprotect|\bsecure\b|(can't|cannot|can not) (open|read|get into|sign in)|not enough to sign in/i.test(
        text,
      ),
  );
  // So that this test keeps finding them.
  expect(promises.map(([key]) => key)).toEqual(
    expect.arrayContaining(["secondStep.intro", "email.secondStepGuessed.body"]),
  );
  for (const [key, text] of promises) expect(text, key).toMatch(/\bweek\b/);
  expect(t("en", "email.secondStepGuessed.body")).not.toMatch(/protects your account/);
});

it("the iPhone's question names what is read, and promises nothing about it", () => {
  const asked = t("en", "permission.healthRead");
  expect(asked).toMatch(/kinds you turn on, such as steps, sleep and weight/);
  expect(asked).toMatch(/changes nothing in Apple Health/);
  expect(asked).not.toMatch(/complete picture/);
});

it("the first page promises no more than the text that people agree to", () => {
  const agreed = LEGAL.health_data.body.join(" ");
  expect(agreed).toContain(t("en", "promise.line2"));
  // Other companies store it, and a court can ask for it: "never" would not be true.
  for (const [key, text] of Object.entries(en).filter(([key]) => key.startsWith("promise."))) {
    expect(text, key).not.toMatch(/\b(never|without your consent)\b/i);
  }
});

it("the text on health data says what waits on a phone or watch, and for how long", () => {
  const agreed = LEGAL.health_data.body.join(" ");
  // Section 7.2 of the design of widgets, watch and Siri. Nothing can remove it while the app is closed.
  expect(agreed).toContain("waits on your phone or watch until it is saved");
  expect(agreed).toContain("also if your session ends by itself");
  expect(agreed).toContain(
    "After 7 days it is no longer sent, and goes the next time the app opens",
  );
  // The table LateAction of the API, which its sweep empties.
  expect(agreed).toContain("a random number and the time at which it came, for about 30 days");
});

it("the text on health data and the page say when a widget of Android can't be brought up to date", () => {
  const agreed = LEGAL.health_data.body.join(" ");
  // Android then runs nothing of the app, not even what empties the widget.
  for (const text of [agreed, t("en", "phone.out.stays.android")]) {
    expect(text).toMatch(
      /keeps its last picture if you stop the app .* or if the phone puts it to sleep/,
    );
    expect(text).toMatch(/until you open the app again/);
  }
});
