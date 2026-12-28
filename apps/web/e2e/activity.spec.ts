// The activity log in words, on the website.

import { expect } from "@playwright/test";

import { signUp, test } from "./people";
import { addRecords } from "./records";

test("says in plain words what happened", async ({ page }) => {
  await signUp(page, "reader@example.com");
  await addRecords(page);
  await page.goto("/home");
  await expect(page.getByRole("link", { name: "Conditions 2 now" })).toBeVisible();
  await page.goto("/records/documents");
  // Of the kind "mental health".
  await expect(page.getByText("Sensitive document")).toBeVisible();
  await page.goto("/audit");
  for (const sentence of [
    "Your account was created.",
    "Your medications were viewed.",
    "Your conditions were viewed.",
    "Your list of documents was viewed.",
    "A medication was added.",
    "A condition was added.",
    "A check-in was saved.",
    "A document was uploaded.",
  ]) {
    await expect(page.getByText(sentence).first(), sentence).toBeVisible();
  }
  // No internal names, states or numbers.
  const words = await page.locator("main").innerText();
  expect(words).not.toMatch(/\w+[._]\w+_\w+|\w\.\w{3,}|→|…|allow|saved\b(?!\.)/);
});

test("has a sentence for an entry that it doesn't know", async ({ page }) => {
  await signUp(page, "later@example.com");
  await page.route(/\/api\/audit/, async (route) => {
    const res = await route.fetch();
    const log = (await res.json()) as { items: object[] };
    const items = log.items.map((item) => ({ ...item, eventType: "auth.something_new" }));
    await route.fulfill({ response: res, json: { ...log, items } });
  });
  await page.goto("/audit");
  await expect(page.getByText("Something else happened in your account.").first()).toBeVisible();
  await expect(page.getByText("something_new")).toHaveCount(0);
});
