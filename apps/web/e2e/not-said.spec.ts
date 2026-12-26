// A form saves only what the person answered. Their doctor reads it.

import { expect, type Page } from "@playwright/test";

import { signUp, test } from "./people";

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
  await page.getByLabel("Pain").selectOption("3/10");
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
  });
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
