// What Home says about each kind of record, and about the next visit.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB } from "../playwright.config";

import { fromPage, signUp, test } from "./people";
import { addRecords } from "./records";

const row = (page: Page, name: string) =>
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

test("Home says in words what is in each list", async ({ page }) => {
  await signUp(page, "home-lists@example.com");
  await page.goto("/home");
  // Nobody told us that there are none, so it doesn't say so.
  for (const name of [
    "Conditions",
    "Medications",
    "Allergies",
    "Vaccines",
    "Visits",
    "Lab results",
  ]) {
    await expect(row(page, name)).toContainText(en["home.nothingYet"]);
  }
  await expect(page.getByText(en["home.nextVisit"])).toHaveCount(0);

  await addRecords(page);
  await addVisits(page, [{ type: "dental", startTime: "2100-02-01T00:00:00.000Z" }]);
  await page.reload();
  await expect(row(page, "Medications")).toContainText("1 now");
  await expect(row(page, "Visits")).toContainText("1 coming up");
  await row(page, "Medications").click();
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

test("the sky on Home follows the time where the person is", async ({ page }) => {
  await signUp(page, "home-sky@example.com");
  for (const [hour, sky] of [
    [4, "night"],
    [5, "morning"],
    [10, "day"],
    [17, "evening"],
    [21, "night"],
  ] as const) {
    await page.clock.setFixedTime(new Date(2027, 5, 1, hour));
    await page.goto("/home");
    await expect(page.locator(".sky"), `${hour}`).toHaveClass(new RegExp(`sky-${sky}\\b`));
  }
});
