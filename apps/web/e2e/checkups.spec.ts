// Checkups: what is due and why, saving when one was done, and the choice about sexual health.

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { fromPage, settled, signUp, test } from "./people";

const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page, name: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { level: 3, name, exact: true }) });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const said = (page: Page, text: string) =>
  expect(page.getByRole("status").filter({ hasText: text })).toBeFocused();

async function change(page: Page, path: string, body: object): Promise<void> {
  const isOk = await page.evaluate(
    async ([headers, to, json]) => {
      const init = { method: "PATCH", headers: { ...headers, "Content-Type": "application/json" } };
      return (await fetch(`/api/${to}`, { ...init, body: JSON.stringify(json) })).ok;
    },
    [await fromPage(page), path, body] as const,
  );
  expect(isOk).toBe(true);
}

test("from Me to a checkup that is due, and its date", async ({ page }) => {
  await signUp(page, "checkups@example.com");
  await page.goto("/me");
  await page.getByRole("link", { name: /^Checkups/ }).click();
  await expect(page).toHaveTitle(/Checkups/);
  await expect(page.getByText(en["checkups.notReviewedMore"])).toBeVisible();
  await expect(page.getByText(en["checkups.notAll"])).toBeVisible();

  const due = group(page, "Due now");
  const eyes = card(page, "Eye exam");
  await expect(due.getByRole("heading", { level: 3 })).toHaveText([
    "Blood pressure check",
    "Eye exam",
    "Dentist visit",
  ]);
  await expect(eyes).toContainText(en["checkups.noDate"]);
  await expect(eyes).toContainText("Not yet reviewed by a doctor.");
  // As text: no page points at another site.
  await expect(eyes).toContainText(/Source: American Academy[^.]*aao\.org\//);
  await expect(eyes.getByRole("link", { name: /Source/ })).toHaveCount(0);
  await eyes.getByText("Why am I seeing this?").click();
  await expect(eyes.getByText("You are 41. This is for ages 18 and older.")).toBeVisible();
  await expect(eyes.getByText("How often: every 2 to 4 years.")).toBeVisible();
  // What they haven't told us is asked for, and not guessed.
  await expect(group(page, "We need an answer from you")).toContainText(
    "You haven't told us your height and weight.",
  );
  expect(await hardToRead(page)).toEqual([]);

  await button(page, "I had this done: Eye exam").click();
  await button(page, "Save").click();
  await expect(eyes.getByRole("alert")).toHaveText(en["checkups.done.dateNeeded"]);
  await eyes.getByLabel("Year").fill("2999");
  await button(page, "Save").click();
  await expect(eyes.getByRole("alert")).toHaveText(en["date.yearCantBe"]);
  const year = new Date().getFullYear();
  await eyes.getByLabel("Year").fill(String(year));
  await button(page, "Save").click();
  await said(page, "Saved.");
  await expect(group(page, "Done, not due yet")).toContainText("Eye exam");
  await expect(eyes).toContainText(`Last one: ${year}`);
  await expect(eyes).toContainText(`Next one: January 1, ${year + 2}`);

  // It is still there after loading the page again, and can be taken back.
  await page.reload();
  await expect(eyes).toContainText(`Last one: ${year}`);
  await eyes.getByText("More").click();
  await settled(page);
  await button(page, `Remove ${year}: Eye exam`).click();
  await settled(page);
  await eyes.getByRole("button", { name: "Remove", exact: true }).click();
  await said(page, "The date was removed.");
  await expect(due).toContainText("Eye exam");
});

test("what their doctor said, hiding one, and one of their own", async ({ page }) => {
  await signUp(page, "checkups-own@example.com");
  await page.goto("/me/checkups");
  const dentist = card(page, "Dentist visit");
  const next = new Date().getFullYear() + 1;
  await dentist.getByText("More").click();
  await button(page, "Change: Dentist visit").click();
  await dentist.getByLabel("Date of the next one").fill(`${next}-12-20`);
  await button(page, "Save").click();
  await said(page, "Saved.");
  await expect(dentist).toContainText(`Next one: December 20, ${next}`);
  await expect(dentist).toContainText("You set this date.");

  await dentist.getByText("More").click();
  await button(page, "Hide this checkup: Dentist visit").click();
  await said(page, en["checkups.hidden"]);
  await expect(dentist).toBeHidden();
  await page.getByText("Hidden by you (1)").click();
  await expect(dentist).toBeVisible();

  await button(page, "Add a checkup").click();
  await page.getByLabel("Name", { exact: true }).fill("Skin check");
  await page.getByLabel("Every how many months?").fill("6");
  await button(page, "Save").click();
  await said(page, "The checkup was added.");
  const skin = card(page, "Skin check");
  await expect(group(page, "Due now")).toContainText("Skin check");
  await expect(skin).toContainText("You set the time to 6 months.");
  // It is their own, so there is no source to show.
  await expect(skin.getByRole("link")).toHaveCount(0);

  // One whose name others should not see says it only when they ask for it.
  await button(page, "Add a checkup").click();
  await page.getByLabel("Name", { exact: true }).fill("HIV test");
  await button(page, "Save").click();
  await said(page, "The checkup was added.");
  await expect(card(page, "Sensitive checkup")).toBeVisible();
  expect(await page.content()).not.toContain("HIV");
  expect(await hardToRead(page)).toEqual([]);
  await button(page, "Show this checkup").click();
  await expect(page.getByRole("heading", { level: 3, name: "HIV test" })).toBeFocused();
  await expect(button(page, "I had this done: HIV test")).toBeVisible();
});

test("sexual health is there only for those who choose it", async ({ page }) => {
  await signUp(page, "checkups-choice@example.com");
  await page.goto("/me/checkups");
  await expect(button(page, "Show sexual health checkups")).toBeVisible();
  await expect(page.getByText(/HIV|yphilis|hlamydia/)).toHaveCount(0);
  await button(page, "Show sexual health checkups").click();
  await said(page, en["checkups.sexual.isOn"]);
  await expect(card(page, "Hepatitis C test")).toContainText("Due");
  await page
    .getByRole("group", { name: en["checkups.sexual.chance"] })
    .getByRole("button", { name: "Yes" })
    .click();
  await said(page, "Your answer was saved.");
  await expect(card(page, "Syphilis test")).toContainText("Ask your doctor");
  expect(await hardToRead(page)).toEqual([]);
  // No address or title says it.
  expect(page.url()).toMatch(/\/me\/checkups$/);
  await button(page, "Don't show sexual health checkups").click();
  await said(page, en["checkups.sexual.isOff"]);
  await expect(page.getByText(/HIV|yphilis|hlamydia/)).toHaveCount(0);
});

test("outside the US nothing is said to be due", async ({ page }) => {
  await signUp(page, "checkups-abroad@example.com");
  await page.goto("/me/checkups");
  await button(page, "Show sexual health checkups").click();
  const hiv = card(page, "HIV test");
  await expect(hiv).toContainText(en["checkups.rule.hiv.about"]);
  await button(page, "I had this done: HIV test").click();
  await hiv.getByLabel("Year").fill("2020");
  await button(page, "Save").click();
  await said(page, "Saved.");

  await change(page, "account", { country: "FR" });
  await page.goto("/me/checkups");
  await expect(page.getByText(en["checkups.otherCountry"])).toBeVisible();
  await expect(page.getByText("Due now")).toHaveCount(0);
  // What they saved is there, without a word of ours about it.
  await expect(page.getByRole("heading", { level: 3 })).toHaveText(["HIV test"]);
  await expect(hiv).toContainText("Last one: 2020");
  await expect(hiv).not.toContainText(en["checkups.rule.hiv.about"]);
  await expect(hiv).not.toContainText(/suggested|How often|enough/);
  await expect(hiv.getByRole("link")).toHaveCount(0);
  await expect(button(page, "Add a checkup")).toBeVisible();
});
