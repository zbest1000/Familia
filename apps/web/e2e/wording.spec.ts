// What the pages say must be true today, and in plain words.

import { en } from "@familia/copy";
import { expect } from "@playwright/test";

import { confirmEmail, fillDetails, signUp, test } from "./people";
import { addRecords } from "./records";

test("nothing promises what the app can't do or ensure", async ({ page }) => {
  const promises = Object.entries(en).filter(([key]) => key.startsWith("promise.line"));
  expect(promises.length).toBeGreaterThan(1);
  for (const path of ["/", "/signup"]) {
    await page.goto(path);
    for (const [, text] of promises) await expect(page.getByText(text)).toBeVisible();
    const words = await page.locator("body").innerText();
    expect(words).not.toMatch(/encrypt|export|delete|anytime|any time/i);
  }
  // And where people agree, before their account is made.
  await page.goto("/signup");
  await confirmEmail(page, "promised@example.com");
  await fillDetails(page);
  for (const [, text] of promises) await expect(page.getByText(text)).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/encrypt|export|delete|any ?time/i);
});

test("the pages use plain words", async ({ page }) => {
  await signUp(page, "plain-words@example.com");
  await addRecords(page);
  for (const [path, words] of [
    ["/records/documents", ["Scan", "Prescription", "PDF", "less than 1 KB", "Text not read yet"]],
    ["/records/medications", ["completed", "50 mcg"]],
    ["/records/conditions", ["in remission", "Mild"]],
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
  await expect(page.getByLabel("Current medications")).toBeChecked();
  await expect(page.getByLabel("Current conditions")).toBeChecked();
});

test("each field has a label that stays when something is typed", async ({ page }) => {
  await signUp(page, "titled@example.com");
  await page.goto("/records/documents");
  await expect(page.getByLabel("File (a PDF or a photo)")).toHaveAttribute("type", "file");
  await expect(page.getByText("File (a PDF or a photo)", { exact: true })).toBeVisible();
  await page.getByLabel("Title (optional)").fill("Letter");
  await expect(page.getByText("Title (optional)", { exact: true })).toBeVisible();
  await page.getByLabel("Kind of document").selectOption("Prescription");
  await expect(page.getByText("Kind of document (optional)", { exact: true })).toBeVisible();

  // Of the others, one for each kind of field.
  await page.goto("/records/medications/new");
  for (const label of ["Name", "Dose", "How often", "Why you take it", "Notes"]) {
    await page.getByLabel(label, { exact: true }).fill("Levothyroxine");
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  const began = page.getByRole("group", { name: "When you started" });
  await began.getByLabel("Year").fill("2019");
  await expect(began.getByText("Year", { exact: true })).toBeVisible();
  await expect(began.getByText("When you started")).toBeVisible();
});
