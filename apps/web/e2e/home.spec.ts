// What Home says about each kind of record, and about the next visit.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB } from "../playwright.config";

import { fromPage, signUp, test } from "./people";
import { addRecords } from "./records";

const folder = (page: Page, name: string) =>
  page.getByRole("region", { name: en["home.myHealth"] }).getByRole("link", { name });

async function addVisits(page: Page, visits: object[]): Promise<void> {
  const statuses = await page.evaluate(
    async ([headers, bodies]) =>
      Promise.all(
        bodies.map(async (body) => {
          const res = await fetch("/api/health/visits", {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ status: "planned", startTimePrecision: "day", ...body }),
          });
          return res.status;
        }),
      ),
    [await fromPage(page), visits] as const,
  );
  expect(statuses).toEqual(visits.map(() => 201));
}

test("the first page says that there are families, where there are", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(en["landing.family"])).toBeVisible();
  await page.goto(NO_FAMILY_WEB);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(en["landing.family"])).toHaveCount(0);
});

test("Home says in words what is in each folder", async ({ page }) => {
  await signUp(page, "home-folders@example.com");
  await page.goto("/home");
  // Nobody told us that there are none, so it doesn't say so.
  for (const name of ["Conditions", "Medications", "Allergies", "Vaccines", "Visits"]) {
    await expect(folder(page, name)).toContainText(en["home.nothingYet"]);
  }
  await expect(page.getByText(en["home.nextVisit"])).toHaveCount(0);

  await addRecords(page);
  await addVisits(page, [{ type: "dental", startTime: "2100-02-01T00:00:00.000Z" }]);
  await page.reload();
  await expect(folder(page, "Medications")).toContainText("1 now");
  await expect(folder(page, "Visits")).toContainText("1 coming up");
  await folder(page, "Medications").click();
  await expect(page).toHaveURL(/\/records\/medications$/);
});

test("a folder opens where it can be seen, not where another one shows", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signUp(page, "home-press@example.com");
  await page.goto("/records");
  // Beside the tab of the second folder, the first one can be seen.
  const second = await page
    .locator('main a[href="/records/medications"] .folder-tab')
    .boundingBox();
  if (!second) throw new Error("no tab");
  await page.mouse.click(second.x + second.width + 40, second.y + second.height / 4);
  await expect(page).toHaveURL(/\/records\/conditions$/);

  await page.goto("/records");
  await page.locator('main a[href="/records/medications"] .folder-tab').click();
  await expect(page).toHaveURL(/\/records\/medications$/);
});

test("Home shows the next visit, and of a sensitive one only that there is one", async ({
  page,
}) => {
  await signUp(page, "home-visit@example.com");
  await addVisits(page, [
    { type: "vision", startTime: "2100-03-01T00:00:00.000Z" },
    { type: "dental", startTime: "2100-02-01T00:00:00.000Z" },
    { type: "specialist", startTime: "2020-02-01T00:00:00.000Z", status: "finished" },
  ]);
  await page.goto("/home");
  const main = page.getByRole("main");
  await expect(main.getByText("Dentist")).toBeVisible();
  await expect(main.getByText(/February 1, 2100|1 February 2100/)).toBeVisible();
  await expect(main.getByText("Eye care")).toHaveCount(0);

  await addVisits(page, [
    { type: "psychiatric", startTime: "2100-01-01T00:00:00.000Z", sensitivity: "sensitive" },
  ]);
  await page.reload();
  await expect(main.getByText(en["home.nextVisit.sensitive"])).toBeVisible();
  expect(await page.content()).not.toMatch(/psychiatr|January 1, 2100|1 January 2100/i);
});
