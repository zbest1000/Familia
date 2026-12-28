// Results of laboratory tests: written down as the report says them, and over time. What they
// share with all records is in records-pages.spec.ts.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { signUp, test } from "./people";
import { group, heading, imported, main, RESULTS, rows, save } from "./record-kinds";

const fill = (page: Page, label: string, value: string) =>
  page.getByLabel(label, { exact: true }).fill(value);
const card = (page: Page) =>
  main(page).getByRole("heading", { name: "This test over time", exact: true });
const chart = (page: Page) => main(page).getByRole("img", { name: /^Line chart/ });
const day = (value: string) => ({
  takenOn: `${value}T00:00:00.000Z`,
  takenOnPrecision: "day",
});
const openNamed = async (page: Page, name: RegExp) => {
  await page.goto("/records/results");
  await main(page).getByRole("link", { name }).click();
};

test("a result is added from Add, and shown as the report says it", async ({ page }) => {
  const email = "lab-result@example.com";
  await signUp(page, email);
  await page.goto("/add");
  await main(page)
    .getByRole("link", { name: /^Lab result/ })
    .click();
  await expect(heading(page, "Add a lab result")).toBeFocused();
  await fill(page, "Name of the test", "Cholesterol");
  await fill(page, "Result", "180.50");
  await fill(page, "Unit", "mg/dl");
  await fill(page, "The lab's range", "125 to 200");
  await fill(page, "The lab's mark", "*");
  await fill(page, "Where it was done", "Example Lab");
  await page.getByLabel("Is this result final?").selectOption("Yes");

  // A day that is still to come is refused, beside the field.
  await page.getByLabel("Year", { exact: true }).fill(String(new Date().getFullYear() + 1));
  await save(page);
  await expect(page.getByText(en["date.future"])).toBeVisible();
  await page.getByLabel("Year", { exact: true }).fill("2024");
  await save(page);

  await expect(heading(page, "Cholesterol")).toBeFocused();
  for (const text of ["180.50 mg/dl", "125 to 200", "*", "2024", "Example Lab", "You added it"]) {
    await expect(main(page)).toContainText(text);
  }
  // Only one, so there is nothing to compare. And we have nothing to say about it.
  await expect(card(page)).toHaveCount(0);
  await expect(main(page)).not.toContainText(/normal|healthy|too high|too low|good|bad/i);
  expect(await rows(email, RESULTS)).toMatchObject([
    { value: "180.50", unit: "mg/dl", unitCode: "mg/dL", flag: "*", status: "final" },
  ]);
  // No health content in the address.
  expect(page.url()).not.toMatch(/chol|180/i);

  await page.goto("/records/results");
  await expect(main(page)).toContainText(en["results.about"]);
  await expect(main(page)).toContainText(en["results.typedIn"]);
  await expect(group(page, "Your results")).toContainText("180.50 mg/dl · 2024");
});

test("the same test over time is a chart, and a table with the same numbers", async ({ page }) => {
  const email = "lab-trend@example.com";
  await signUp(page, email);
  const add = (value: string, date: string, more: object = {}) =>
    imported(email, RESULTS, {
      ...{ name: "Glucose", value, unit: "mg/dL", unitCode: "mg/dL", ...day(date), ...more },
    });
  await add("99", "2023-03-01", { referenceRange: "70 to 99" });
  await add("104.5", "2024-03-01", { flag: "H" });
  await add("90", "2025-03-01");
  await add("<20", "2025-04-01");
  await add("5.1", "2022-03-01", { unit: "mmol/L", unitCode: "mmol/L" });
  await add("7", "2025-03-01", { name: "Something else" });

  await openNamed(page, /90 mg\/dL/);
  await expect(card(page)).toBeVisible();
  await expect(chart(page)).toHaveAccessibleName(
    /^Line chart with 3 results, from March 1, 2023 to March 1, 2025\./,
  );
  await expect(chart(page).locator("title")).toHaveText([
    "March 1, 2023: 99 mg/dL",
    "March 1, 2024: 104.5 mg/dL",
    "March 1, 2025: 90 mg/dL",
  ]);
  await expect(main(page)).toContainText(en["trend.notDrawn"]);
  await expect(main(page)).not.toContainText(en["trend.hidden"]);

  await page.getByRole("button", { name: "Show as a table" }).click();
  await expect(chart(page)).toHaveCount(0);
  await expect(page.getByRole("table").getByRole("row")).toHaveText([
    /^Date/,
    "April 1, 2025<20 mg/dL",
    "March 1, 202590 mg/dL",
    "March 1, 2024104.5 mg/dLH",
    "March 1, 202399 mg/dL70 to 99",
    "March 1, 20225.1 mmol/L",
  ]);
  await page.getByRole("button", { name: "Show as a chart" }).click();
  await expect(chart(page)).toBeVisible();
});

test("a sensitive result is not in the chart of another one", async ({ page }) => {
  const email = "lab-hidden@example.com";
  await signUp(page, email);
  for (const [value, date, sensitivity] of [
    ["11", "2023-03-01", "standard"],
    ["12", "2024-03-01", "standard"],
    ["7777", "2025-03-01", "sensitive"],
  ] as const) {
    const fields = { name: "Testosol", value, unit: "U/L", unitCode: "U/L", sensitivity };
    await imported(email, RESULTS, { ...fields, ...day(date) });
  }
  await openNamed(page, /11 U\/L/);
  await expect(chart(page)).toHaveAccessibleName(/^Line chart with 2 results/);
  await expect(main(page)).toContainText(en["trend.hidden"]);
  await expect(main(page)).not.toContainText("7777");
  // They have opened a sensitive one, so its own page has all of them.
  await openNamed(page, /^Sensitive lab result/);
  await expect(chart(page)).toHaveAccessibleName(/^Line chart with 3 results/);
  await expect(main(page)).not.toContainText(en["trend.hidden"]);
});

for (const size of ["100%", "200%"]) {
  test(`the chart and the table fit on a small phone with text at ${size}`, async ({ page }) => {
    const email = `lab-small-${size.slice(0, 3)}@example.com`;
    await page.setViewportSize({ width: 320, height: 800 });
    await signUp(page, email);
    const unit = "milliliters/minute/1.73 square-meters-of-body-surface";
    const referenceRange = "More than 59 for adults of all ages, as measured by this laboratory";
    for (const [value, date] of [
      ["1012.25", "2023-09-30"],
      ["1104.75", "2025-09-30"],
      ["<1000", "2025-10-30"],
    ] as const) {
      const fields = { name: "Filtration", value, unit, referenceRange, flag: "LOW*" };
      await imported(email, RESULTS, { ...fields, unitCode: null, ...day(date) });
    }
    await openNamed(page, /1104\.75/);
    await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);

    const check = async (name: string) => {
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, name).toBeLessThanOrEqual(clientWidth);
      expect(await hardToRead(page), name).toEqual([]);
    };
    await expect(chart(page)).toBeVisible();
    // It is still wide enough to see how the line goes.
    expect((await chart(page).boundingBox())?.width).toBeGreaterThan(80);
    await check("the chart");
    await page.getByRole("button", { name: "Show as a table" }).click();
    await expect(page.getByRole("table")).toContainText(referenceRange);
    await check("the table");
  });
}
