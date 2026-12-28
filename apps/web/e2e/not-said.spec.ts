// A form saves only what the person answered. Their doctor reads it.

import { expect, type Page } from "@playwright/test";

import { answer, clear, isNotAnswered, question, tap } from "./check-in";
import { fromPage, signUp, test } from "./people";

/** The record that the API stored, as it answers. */
async function saved(page: Page, path: string, act: () => Promise<void>): Promise<object> {
  const answered = page.waitForResponse(
    (r) => r.request().method() === "POST" && r.url().endsWith(path),
  );
  await act();
  return (await (await answered).json()) as object;
}
const save = (page: Page) => page.getByRole("button", { name: "Save" }).click();
/** On the page for a new one: nothing of the last one is in it. */
const openNew = async (page: Page, kind: "medications" | "conditions") => {
  await page.goto(`/records/${kind}/new`);
  for (const box of await page.locator("main").getByRole("textbox").all()) {
    await expect(box).toHaveValue("");
  }
};
const name = (page: Page) => page.getByLabel("Name", { exact: true });

test("a medicine without how often, and one with it", async ({ page }) => {
  await signUp(page, "not-said-medicine@example.com");
  await openNew(page, "medications");
  await name(page).fill("Testol");
  let record = await saved(page, "/health/medications", () => save(page));
  expect(record).toMatchObject({
    ...{ name: "Testol", status: "unknown", doseText: null, frequencyText: null, reason: null },
  });
  await expect(page.getByRole("heading", { name: "Testol" })).toBeVisible();

  await openNew(page, "medications");
  await name(page).fill("Testrin");
  await page.getByLabel("How often").fill("twice daily");
  record = await saved(page, "/health/medications", () => save(page));
  expect(record).toMatchObject({ frequencyText: "twice daily" });
  await expect(page.getByRole("heading", { name: "Testrin" })).toBeVisible();
  // The doctor's PDF prints it, so the page shows it too.
  await page.goto("/records/medications");
  const item = (text: string) => page.getByRole("listitem").filter({ hasText: text });
  await expect(item("Testrin")).toContainText("twice daily");
  await expect(item("Testol")).toHaveText(/^Testoladded by you · not known if you take it now$/);
});

test("what was typed and then thrown away does not come back", async ({ page }) => {
  await signUp(page, "not-said-cancelled@example.com");
  await openNew(page, "conditions");
  await name(page).fill("Testitis");
  await page.getByLabel("How severe it is").selectOption("Severe");
  await page.getByRole("button", { name: "Throw away what I typed" }).click();
  await page.getByRole("link", { name: "Add a condition" }).click();
  await expect(name(page)).toHaveValue("");
  await expect(page.getByLabel("How severe it is")).toHaveValue("");
});

test("a condition, without saying how severe it is", async ({ page }) => {
  await signUp(page, "not-said-condition@example.com");
  for (const [called, choice, stored] of [
    ["Testitis", undefined, null],
    // An answer too, and not the same as none.
    ["Testemia", "Not sure", "unknown"],
    ["Testosis", "Moderate", "moderate"],
  ] as const) {
    await openNew(page, "conditions");
    const severity = page.getByLabel("How severe it is");
    await expect(severity).toHaveValue("");
    await name(page).fill(called);
    if (choice) await severity.selectOption(choice);
    const record = await saved(page, "/health/conditions", () => save(page));
    expect(record).toMatchObject({ name: called, severity: stored });
    await expect(page.getByRole("heading", { name: called })).toBeVisible();
    const row = page.getByText("How severe it is");
    if (!choice) await expect(row).toHaveCount(0);
    else await expect(row.locator("xpath=following-sibling::dd")).toHaveText(choice);
  }
});

test("a check-in with only some answers", async ({ page }) => {
  await signUp(page, "not-said-check-in@example.com");
  await page.goto("/checkin");
  for (const name of ["Pain", "Mood", "Energy"] as const) await isNotAnswered(page, name);
  // It is asked no more. One that has an answer to it still shows it: see journal.spec.ts.
  await expect(question(page, "Physical")).toHaveCount(0);
  // With no answer at all there is nothing to save.
  await page.getByRole("button", { name: "Save check-in" }).click();
  const ask = page.getByText("Answer at least one question, or write a note.");
  await expect(ask).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved" })).toHaveCount(0);
  await tap(page, "Pain", 3);
  await expect(ask).toHaveCount(0);
  await tap(page, "Energy", 8);
  await clear(page, "Energy");
  await expect(answer(page, "Energy", 1)).toBeFocused();
  await isNotAnswered(page, "Energy");
  const record = await saved(page, "/health/check-ins", async () => {
    await page.getByRole("button", { name: "Save check-in" }).click();
  });
  expect(record).toMatchObject({
    physical: null,
    mental: null,
    energy: null,
    pain: 3,
    symptoms: [],
    cadence: null,
  });
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("the check-in fits a phone at twice the text size", async ({ page }) => {
  await signUp(page, "big-text@example.com");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/checkin");
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  const right = async (what: string) => {
    const box = await page.locator(what).first().boundingBox();
    return (box?.x ?? 0) + (box?.width ?? 0);
  };
  const form = await right("main form");
  for (const id of ["pain", "mental", "energy"]) {
    expect(await right(`#${id}`), id).toBeLessThanOrEqual(form + 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a pain scale from 0 to 10, where 0 is an answer", async ({ page }) => {
  await signUp(page, "not-said-pain@example.com");
  await page.goto("/checkin");
  const pain = question(page, "Pain");
  const ends = "0 means no pain. 10 means the worst pain imaginable.";
  await expect(page.getByText(ends)).toBeVisible();
  await expect(pain).toHaveAccessibleDescription(ends);
  expect(await pain.locator("label").allInnerTexts()).toEqual([
    "0 No pain",
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"],
    "10 Worst pain imaginable",
  ]);
  await expect(question(page, "Energy").locator("label").first()).toHaveText("1 Very low");

  // It is enough on its own.
  await tap(page, "Pain", 0);
  await expect(answer(page, "Pain", 0)).toBeChecked();
  const record = await saved(page, "/health/check-ins", async () => {
    await page.getByRole("button", { name: "Save check-in" }).click();
  });
  expect(record).toMatchObject({ pain: 0, physical: null, mental: null, energy: null });
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("a document, without saying what kind it is", async ({ page }) => {
  await signUp(page, "not-said-document@example.com");
  await page.goto("/records/documents");
  const kind = page.getByLabel("Kind of document (optional)");
  for (const [title, choice] of [
    ["Scan one", undefined],
    ["Scan two", "Other, or not sure"],
    ["Scan three", "Dental"],
    ["Scan four", undefined],
  ] as const) {
    await expect(kind).toHaveValue("");
    await page.getByLabel("File (a PDF or a photo)").setInputFiles({
      name: "scan.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4"),
    });
    await page.getByLabel("Title (optional)").fill(title);
    if (choice) await kind.selectOption(choice);
    const document = await saved(page, "/vault/documents", () =>
      page.getByRole("button", { name: "Upload" }).click(),
    );
    expect(document).toMatchObject({ kind: choice === "Dental" ? "dental" : "generic_medical" });
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }
  const list = page.locator("main").getByRole("list");
  await expect(list.getByText("Dental", { exact: true })).toHaveCount(1);
  await expect(list).not.toContainText("Other, or not sure");
});

test("a dose that is only a number, a unit and a route is shown", async ({ page }) => {
  await signUp(page, "coded-dose@example.com");
  const status = await page.evaluate(
    async (headers) =>
      (
        await fetch("/api/health/medications", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            ...{ name: "Testol", doseValue: 10, doseUnit: "mg", route: "oral" },
            status: "active",
          }),
        })
      ).status,
    await fromPage(page),
  );
  expect(status).toBe(201);
  await page.goto("/records/medications");
  const testol = page.getByRole("listitem").filter({ hasText: "Testol" });
  await expect(testol).toContainText("10 mg · oral");
});
