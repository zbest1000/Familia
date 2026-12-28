// Dose times, marking what was taken, and refills. What the server does is in
// apps/api/tests/medication-day.test.ts.

import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { fromPage, signUp, test } from "./people";

/** Adds a current medication of whoever is signed in on this page. Returns its ID. */
async function add(page: Page, name: string, sensitivity = "standard"): Promise<string> {
  const saved = await page.evaluate(
    async ({ headers, body }) => {
      const res = await fetch("/api/health/medications", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return (await res.json()) as { id: string };
    },
    { headers: await fromPage(page), body: { name, sensitivity, status: "active" } },
  );
  expect(saved.id).toBeTruthy();
  return saved.id;
}

const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("set dose times, mark a dose, undo it, and see it in the past doses", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signUp(page, "doses@example.com");
  await expect(page.getByRole("link", { name: "Open today's medications" })).toHaveCount(0);
  await add(page, "Levothyroxine");
  const main = page.locator("main");

  await page.goto("/records");
  await main.getByRole("link", { name: /^Today's medications/ }).click();
  await expect(main.getByText("No doses today.")).toBeVisible();
  await main.getByRole("link", { name: /^Levothyroxine/ }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Dose times and refill");
  await expect(page).toHaveTitle(/^Dose times and refill/);

  // What is missing is said at its field.
  await main.getByRole("button", { name: "Save dose times" }).click();
  await expect(main.getByText("Choose how often you take it.")).toBeVisible();
  await main.getByLabel("At set times").check();
  await main.getByLabel("Time 1", { exact: true }).fill("08:00");
  await main.getByRole("button", { name: "Add another time" }).click();
  await expect(main.getByLabel("Time 2", { exact: true })).toBeFocused();
  await main.getByRole("button", { name: "Save dose times" }).click();
  await expect(main.getByText("Enter a time.")).toBeVisible();
  await main.getByLabel("Time 2", { exact: true }).fill("20:30");
  await main.getByRole("button", { name: "Save dose times" }).click();
  await expect(main.getByText("The dose times are saved.")).toBeFocused();
  await expect(main.getByText(/^Every day at 8:00\sAM and 8:30\sPM$/)).toBeVisible();

  await main.getByLabel("How many I have").check();
  await main.getByLabel("How many do you have now?").fill("4");
  await main.getByLabel("How many do you take each time?").fill("0");
  await main.getByRole("button", { name: "Save refill" }).click();
  await expect(main.getByText("Enter a number that is more than 0.")).toBeVisible();
  await main.getByLabel("How many do you take each time?").fill("1");
  await main.getByRole("button", { name: "Save refill" }).click();
  await expect(main.getByText("The refill is saved.")).toBeFocused();
  expect(await fits(page)).toBe(true);
  expect(await hardToRead(page)).toEqual([]);

  await main.getByRole("link", { name: "Today's medications" }).click();
  await expect(main.getByRole("heading", { name: "Refill soon" })).toBeVisible();
  const taken = main.getByRole("button", { name: "Taken: Levothyroxine, 8:00 AM" });
  const undo = main.getByRole("button", { name: "Undo: Levothyroxine, 8:00 AM" });
  // The second tap of a double tap does not undo it.
  await taken.dblclick();
  await expect(undo).toBeFocused();
  await page.waitForTimeout(800);
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(taken).toBeFocused();
  await main.getByRole("button", { name: "Skipped: Levothyroxine, 8:30 PM" }).click();
  await expect(main.getByRole("button", { name: "Undo: Levothyroxine, 8:30 PM" })).toBeVisible();
  for (const button of await main.getByRole("button").all()) {
    expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  expect(await fits(page)).toBe(true);
  expect(await hardToRead(page)).toEqual([]);

  // Home says how many, and not of what.
  await page.goto("/home");
  await expect(main.getByText("1 still to mark today.")).toBeVisible();
  await expect(main.getByText("You need a refill soon.")).toBeVisible();
  await expect(main.getByText("Levothyroxine")).toHaveCount(0);

  // Home may stay open for days. It looks again when someone comes back to it.
  let left = 2;
  await page.route("**/api/medication-day?*", async (route) => {
    const response = await route.fetch();
    const day = await response.json();
    const [dose] = day.doses;
    const doses = Array.from({ length: left }, () => ({ ...dose, state: "open", markId: null }));
    await route.fulfill({ response, json: { ...day, doses } });
  });
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await comeBack();
  await expect(main.getByText("2 still to mark today.")).toBeVisible();
  left = 3;
  await comeBack();
  await expect(main.getByText("3 still to mark today.")).toBeVisible();
  await page.unroute("**/api/medication-day?*");

  await main.getByRole("link", { name: "Open today's medications" }).click();
  await main.getByRole("link", { name: "Past doses" }).click();
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Past doses");
  await expect(main.getByRole("button", { name: /^Undo: Levothyroxine/ })).toHaveCount(1);
  expect(await fits(page)).toBe(true);
  expect(await hardToRead(page)).toEqual([]);
});

test("one that is taken as needed, and one that is sensitive", async ({ page }) => {
  await signUp(page, "as-needed@example.com");
  const [seen, hidden] = [await add(page, "Ibuprofen"), await add(page, "Lithium", "sensitive")];
  const main = page.locator("main");
  for (const id of [seen, hidden]) {
    await page.goto(`/records/doses/${id}`);
    await main.getByLabel("Only when I need it").check();
    await main.getByRole("button", { name: "Save dose times" }).click();
    await expect(main.getByText("The dose times are saved.")).toBeVisible();
  }

  await page.goto("/records/doses");
  await main.getByRole("button", { name: "I took it now: Ibuprofen" }).click();
  await expect(main.getByText("Saved.", { exact: true })).toBeVisible();
  await expect(main.getByText("Taken as needed")).toHaveCount(1);
  await main.getByRole("button", { name: /^I took it now: Sensitive medication/ }).click();
  await expect(main.getByText("Taken as needed")).toHaveCount(2);
  await expect(main.getByText("Lithium")).toHaveCount(0);
  await page.goto("/records/doses/history");
  await expect(main.getByText("Taken as needed")).toHaveCount(2);
  await expect(main.getByText("Lithium")).toHaveCount(0);

  await page.goto("/records/doses");
  await main.getByRole("button", { name: /^Undo: Ibuprofen/ }).click();
  await expect(main.getByText("Taken as needed")).toHaveCount(1);
  await expect(main.getByRole("heading", { level: 1 })).toBeFocused();
});

test("a medication that is paused has no dose times to set", async ({ page }) => {
  await signUp(page, "paused-doses@example.com");
  const id = await add(page, "Metformin");
  await page.goto(`/records/medications/${id}`);
  await page.getByRole("link", { name: "Dose times and refill" }).click();
  await expect(page.getByLabel("At set times")).toBeVisible();
  const status = await page.evaluate(
    async ({ headers, id }) =>
      (
        await fetch(`/api/health/medications/${id}`, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ status: "paused" }),
        })
      ).status,
    { headers: await fromPage(page), id },
  );
  expect(status).toBe(200);
  await page.reload();
  await expect(
    page.getByText("You can set dose times for medications that you take now."),
  ).toBeVisible();
});
