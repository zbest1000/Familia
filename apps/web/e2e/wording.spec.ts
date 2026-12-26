// What the pages say must be true today, and in plain words.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { en } from "@familia/copy";
import { expect } from "@playwright/test";

import { signUp, test } from "./people";
import { addRecords } from "./records";

const PHONE = join(__dirname, "../../mobile/src/screens/SignUpScreen.tsx");

test("nothing promises what the app can't do or ensure", async ({ page }) => {
  const promises = Object.entries(en).filter(([key]) => key.startsWith("promise.line"));
  expect(promises.length).toBeGreaterThan(1);
  for (const path of ["/", "/signup"]) {
    await page.goto(path);
    for (const [, text] of promises) await expect(page.getByText(text)).toBeVisible();
    const words = await page.locator("body").innerText();
    expect(words).not.toMatch(/encrypt|export|delete|anytime|any time/i);
  }
  // The phone app takes the same texts.
  const phone = readFileSync(PHONE, "utf8");
  expect(phone).not.toMatch(/encrypted|exportable/);
  for (const [key] of promises) expect(phone).toContain(`"${key}"`);
});

test("the pages use plain words", async ({ page }) => {
  await signUp(page, "plain-words@example.com");
  await addRecords(page);
  for (const [path, words] of [
    ["/vault", ["Letter", "Mental health", "PDF", "less than 1 KB", "Text not read yet"]],
    ["/health", ["completed", "in remission", "mild"]],
    ["/packet", ["A short summary", "no information about allergies"]],
    ["/audit", ["A document was uploaded."]],
  ] as const) {
    await page.goto(path);
    for (const word of words) {
      await expect(
        page.locator("main").getByText(word).filter({ visible: true }).first(),
        word,
      ).toBeVisible();
    }
    const all = await page.locator("main").innerText();
    expect(all, path).not.toMatch(
      /\w_\w|\b0 KB|application\/|status:|clinic|audit|policy|vault|one-page|generic|highly/i,
    );
  }
});

test("the doctor packet offers only what the app can record", async ({ page }) => {
  await signUp(page, "packet-choices@example.com");
  await page.goto("/packet");
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await expect(page.getByLabel("Active medications")).toBeChecked();
  await expect(page.getByLabel("Active conditions")).toBeChecked();
});

test("the title of a document has a label that stays when something is typed", async ({ page }) => {
  await signUp(page, "titled@example.com");
  await page.goto("/vault");
  await page.getByLabel("Title (optional)").fill("Letter");
  await expect(page.getByText("Title (optional)", { exact: true })).toBeVisible();
});
