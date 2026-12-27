// A form saves only what the person answered. Their doctor reads it.

import { expect, type Page } from "@playwright/test";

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
const add = async (page: Page, nth: number) => {
  // An open form turns its own button into "Cancel".
  await page.getByRole("button", { name: "Add", exact: true }).nth(nth).click();
};

test("a medicine without how often, and one with it", async ({ page }) => {
  await signUp(page, "not-said-medicine@example.com");
  await page.goto("/health");
  await add(page, 0);
  await expect(page.getByLabel("How often (optional)")).toHaveValue("");
  await page.getByLabel("Name").fill("Testol");
  let record = await saved(page, "/health/medications", () => save(page));
  expect(record).toMatchObject({
    name: "Testol",
    doseText: null,
    frequencyText: null,
    reason: null,
  });
  const testol = page.getByRole("listitem").filter({ hasText: "Testol" });
  await expect(testol).toHaveText(/^Testol · added by you/);

  await add(page, 0);
  await page.getByLabel("Name").fill("Testrin");
  await page.getByLabel("How often (optional)").fill("twice daily");
  record = await saved(page, "/health/medications", () => save(page));
  expect(record).toMatchObject({ frequencyText: "twice daily" });
  // The doctor's PDF prints it, so the page shows it too.
  const testrin = page.getByRole("listitem").filter({ hasText: "Testrin" });
  await expect(testrin).toHaveText(/^Testrin · twice daily · added by you/);

  // The next one does not start with the last one's answer.
  await add(page, 0);
  await expect(page.getByLabel("How often (optional)")).toHaveValue("");
});

test("what was typed and then cancelled does not come back", async ({ page }) => {
  await signUp(page, "not-said-cancelled@example.com");
  await page.goto("/health");
  await add(page, 0);
  const fields = ["Name", "Dose (optional)", "How often (optional)", "Why you take it (optional)"];
  for (const field of fields) await page.getByLabel(field).fill("Testol");
  await page.getByRole("button", { name: "Cancel" }).click();
  await add(page, 0);
  for (const field of fields) await expect(page.getByLabel(field)).toHaveValue("");
  await page.getByRole("button", { name: "Cancel" }).click();

  await add(page, 1);
  await page.getByLabel("Name").fill("Testitis");
  await page.getByLabel("How severe it is (optional)").selectOption("Severe");
  await page.getByRole("button", { name: "Cancel" }).click();
  await add(page, 1);
  await expect(page.getByLabel("Name")).toHaveValue("");
  await expect(page.getByLabel("How severe it is (optional)")).toHaveValue("");
});

test("a condition, without saying how severe it is", async ({ page }) => {
  await signUp(page, "not-said-condition@example.com");
  await page.goto("/health");
  for (const [name, choice, stored] of [
    ["Testitis", undefined, null],
    ["Testemia", "Not sure", null],
    ["Testosis", "Moderate", "moderate"],
    ["Testalgia", undefined, null], // not what the last one had
  ] as const) {
    await add(page, 1);
    const severity = page.getByLabel("How severe it is (optional)");
    await expect(severity).toHaveValue("");
    await page.getByLabel("Name").fill(name);
    if (choice) await severity.selectOption(choice);
    const record = await saved(page, "/health/conditions", () => save(page));
    expect(record).toMatchObject({ name, severity: stored });
    await expect(page.getByRole("listitem").filter({ hasText: name })).toHaveText(
      stored ? `${name} · ${stored} · added by you` : `${name} · added by you`,
    );
  }
});

test("a check-in with only some answers", async ({ page }) => {
  await signUp(page, "not-said-check-in@example.com");
  await page.goto("/checkin");
  for (const label of ["Physical", "Mental", "Energy", "Pain"]) {
    await expect(page.getByLabel(label)).toHaveValue("");
  }
  // With no answer at all there is nothing to save.
  await page.getByRole("button", { name: "Save check-in" }).click();
  const ask = page.getByText("Answer at least one question, or write a note.");
  await expect(ask).toBeVisible();
  await expect(page.getByRole("heading", { name: "Saved" })).toHaveCount(0);
  await page.getByLabel("Pain").selectOption("3");
  await expect(ask).toHaveCount(0);
  await page.getByLabel("Energy").selectOption("8/10");
  await page.getByLabel("Energy").selectOption("Not answered");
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
  for (const id of ["physical", "mental", "energy", "pain"]) {
    expect(await right(`#${id}`), id).toBeLessThanOrEqual(form + 0.5);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("a pain scale from 0 to 10, where 0 is an answer", async ({ page }) => {
  await signUp(page, "not-said-pain@example.com");
  await page.goto("/checkin");
  const pain = page.getByLabel("Pain");
  const ends = "0 means no pain. 10 means the worst pain imaginable.";
  await expect(page.getByText(ends)).toBeVisible();
  await expect(pain).toHaveAccessibleDescription(ends);
  expect(await pain.locator("option").allInnerTexts()).toEqual([
    "Not answered",
    "0 – No pain",
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"],
    "10 – Worst pain imaginable",
  ]);
  await expect(page.getByLabel("Energy").locator("option").nth(1)).toHaveText("1/10");

  // It is enough on its own.
  await pain.selectOption("0 – No pain");
  await expect(pain).toHaveValue("0");
  const record = await saved(page, "/health/check-ins", async () => {
    await page.getByRole("button", { name: "Save check-in" }).click();
  });
  expect(record).toMatchObject({ pain: 0, physical: null, mental: null, energy: null });
  await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();
});

test("a document, without saying what kind it is", async ({ page }) => {
  await signUp(page, "not-said-document@example.com");
  await page.goto("/vault");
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
  const main = page.locator("main");
  await expect(main.getByText("— Dental")).toHaveCount(1);
  await expect(main.getByText(/^— /)).toHaveCount(1);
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
  await page.goto("/health");
  const testol = page.getByRole("listitem").filter({ hasText: "Testol" });
  await expect(testol).toHaveText(/^Testol · 10 mg · oral/);
});
