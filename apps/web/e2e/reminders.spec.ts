// Reminders: making one, its switches, those from the records, and stopping all emails.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { settled, signUp, test } from "./people";

test.use({ timezoneId: "America/New_York" });

const card = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const said = (page: Page, text: string) =>
  expect(page.getByRole("status").filter({ hasText: text })).toBeFocused();

test("from Me to a reminder, its switches, and away with it", async ({ page }) => {
  await signUp(page, "reminders@example.com");
  await page.goto("/me");
  await page.getByRole("link", { name: /^Reminders/ }).click();
  await expect(page).toHaveTitle(/Reminders/);
  await expect(page.getByText(en["reminders.intro"])).toBeVisible();
  await expect(page.getByText("Times are for this time zone: America/New_York.")).toBeVisible();
  await expect(page.getByText(en["reminders.none"])).toBeVisible();

  // One of their own text, at two times on some days.
  await button(page, "Add a reminder").click();
  await button(page, "Save").click();
  await expect(page.getByRole("alert").getByText(en["reminders.form.kind.needed"])).toBeVisible();
  await expect(page.getByLabel("Take a walk")).toBeFocused();
  await page.getByLabel("Something else").check();
  await page.getByLabel("Your text").fill("Stretch my back");
  await page.getByLabel("Time 1", { exact: true }).fill("20:00");
  await button(page, "Add another time").click();
  await expect(page.getByLabel("Time 2", { exact: true })).toBeFocused();
  await page.getByLabel("Time 2", { exact: true }).fill("08:00");
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]) {
    await page.getByLabel(day).uncheck();
  }
  // Email is off until they turn it on.
  await expect(page.getByLabel(en["reminders.form.email"])).not.toBeChecked();
  await button(page, "Save").click();
  await said(page, "The reminder is saved.");
  const stretch = card(page, "Stretch my back");
  await expect(stretch).toContainText("Saturday and Sunday at 8:00 AM and 8:00 PM");
  await expect(stretch).toContainText(/Next: \w+ \d+, \d{4} at 8:00 [AP]M/);
  await expect(stretch).toContainText(en["reminders.noEmail"]);

  const named = "Stretch my back, Saturday and Sunday at 8:00 AM and 8:00 PM";
  const email = page.getByRole("switch", { name: `Email me: ${named}` });
  await email.click();
  await expect(email).toBeChecked();
  await expect(email).toBeFocused();
  await expect(stretch).not.toContainText(en["reminders.noEmail"]);
  const on = page.getByRole("switch", { name: `On: ${named}` });
  await on.click();
  await expect(on).not.toBeChecked();
  await expect(stretch).toContainText(en["reminders.isOff"]);
  expect(await hardToRead(page)).toEqual([]);

  // Changed to one that comes again and again.
  await button(page, `Change: ${named}`).click();
  await page.getByLabel("Drink water").check();
  await page.getByLabel(en["reminders.form.when.every"]).check();
  await page.getByLabel(en["reminders.form.minutes"]).fill("10");
  await button(page, "Save").click();
  await expect(page.getByText("Enter a whole number from 30 to 720.")).toBeVisible();
  await page.getByLabel(en["reminders.form.minutes"]).fill("90");
  await page.getByLabel("To", { exact: true }).fill("08:00");
  await button(page, "Save").click();
  await expect(page.getByText(en["reminders.form.to.wrong"])).toBeVisible();
  await page.getByLabel("To", { exact: true }).fill("18:00");
  await button(page, "Save").click();
  await said(page, "The reminder is saved.");
  const often = "Saturday and Sunday, every 90 minutes from 9:00 AM to 6:00 PM";
  // It is still there after loading the page again, and still off.
  await page.reload();
  const water = card(page, "Drink water");
  await expect(water).toContainText(often);
  await expect(water).toContainText(en["reminders.isOff"]);

  await settled(page);
  await button(page, `Delete: Drink water, ${often}`).click();
  await settled(page);
  await water.getByRole("button", { name: "Delete", exact: true }).click();
  await said(page, "The reminder is deleted.");
  await expect(page.getByText(en["reminders.none"])).toBeVisible();
});

test("those from the records, no more emails, and another time zone", async ({ page, browser }) => {
  await signUp(page, "reminders-records@example.com");
  await page.goto("/me/reminders");
  for (const name of ["Dose times", "Checkups", "Visits"]) {
    await expect(page.getByRole("switch", { name: `On: ${name}` })).not.toBeChecked();
    await expect(page.getByRole("switch", { name: `Email me: ${name}` })).toHaveCount(0);
  }
  await expect(button(page, "Stop all reminder emails")).toHaveCount(0);
  await page.getByRole("switch", { name: "On: Dose times" }).click();
  const email = page.getByRole("switch", { name: "Email me: Dose times" });
  await email.click();
  await expect(email).toBeChecked();
  await button(page, "Stop all reminder emails").click();
  await said(page, "We won't email you any reminders.");
  await expect(email).not.toBeChecked();
  await expect(page.getByRole("switch", { name: "On: Dose times" })).toBeChecked();

  // On a journey, nothing changes until they say so.
  const away = await browser.newContext({
    storageState: await page.context().storageState(),
    timezoneId: "Europe/Berlin",
  });
  const there = await away.newPage();
  await there.goto(new URL("/me/reminders", page.url()).href);
  await expect(there.getByText("Times are for this time zone: America/New_York.")).toBeVisible();
  await button(there, "Use the time zone of this device").click();
  await said(there, "The time zone is changed.");
  await expect(there.getByText("Times are for this time zone: Europe/Berlin.")).toBeVisible();
  await expect(button(there, "Use the time zone of this device")).toHaveCount(0);
  await away.close();
});
