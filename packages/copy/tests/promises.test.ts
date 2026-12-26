// The link in the email that the second step is on turns it off again. It works for
// a week, for anyone who can read that email.

import { expect, it } from "vitest";

import { en, t } from "../src/index.js";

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
