// Whom a link to join a family is for: whoever opened it, and nobody after them.

import { expect, type Locator, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { familyOf, makeFamily, someone, tokenOf } from "./families";
import {
  agree,
  confirmEmail,
  fillDetails,
  settled,
  signIn,
  signUp,
  signUpOnPages,
  test,
} from "./people";

const button = (on: Page | Locator, name: string | RegExp) =>
  on.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const alert = (page: Page) => page.locator("main").getByRole("alert");
const AGREE = "I agree that this family sees my name and age";
const kept = (page: Page) => page.evaluate(() => window.sessionStorage.getItem("familia.join"));

async function askToJoin(page: Page) {
  await settled(page);
  await page.getByLabel(AGREE).check();
  await button(page, "Ask to join").click();
}

test("'Not you? Start over' forgets the invitation of whoever was there", async ({
  page,
  browser,
}) => {
  await signUp(page, "not-you-ada@example.com");
  const { url } = await makeFamily(page, "Private name");
  const shared = await browser.newPage({ baseURL: WEB });
  await shared.goto(url);
  await shared.getByRole("link", { name: "Create an account" }).click();
  await confirmEmail(shared, "not-you-ben@example.com");
  await button(shared, "Not you? Start over").click();
  await expect(shared.getByLabel("Email")).toBeVisible();
  expect(await kept(shared)).toBeNull();
  await confirmEmail(shared, "not-you-next@example.com");
  await fillDetails(shared, { firstName: "Cleo" });
  await agree(shared);
  await expect(button(shared, "Create a family")).toBeVisible();
  await expect(shared.locator("main")).not.toContainText(/Private name|Ada/);
  await shared.close();
});

test("a plain 'Start over' keeps it, as it is the same person", async ({ page, browser }) => {
  await signUp(page, "over-ada@example.com");
  const { url } = await makeFamily(page, "Same person");
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto(url);
  await other.getByRole("link", { name: "Create an account" }).click();
  await confirmEmail(other, "over-ben@example.com");
  await other.context().clearCookies();
  await other.reload();
  await other.getByRole("link", { name: "Start over" }).click();
  await expect(other.getByLabel("Email")).toBeVisible();
  expect(await kept(other)).toBe(tokenOf(url));
  await other.close();
});

test("signing out in another tab forgets it in every tab", async ({ page, browser }) => {
  await signUp(page, "tabs-ada@example.com");
  const { url } = await makeFamily(page, "In a tab");
  const context = await browser.newContext({ baseURL: WEB });
  const ben = await context.newPage();
  await signUp(ben, "tabs-ben@example.com", "Ben");
  const tab = await context.newPage();
  await tab.goto(url);
  await expect(heading(tab, "In a tab")).toBeVisible();
  // It waits in this one, on a page that needs no session.
  const legal = await context.newPage();
  await legal.goto(url);
  await expect(heading(legal, "In a tab")).toBeVisible();
  await legal.goto("/legal/terms");
  await button(ben, "Sign out").click();
  await expect(ben).toHaveURL(/\/signin/);
  await expect(button(tab, "Scan a code")).toBeVisible();
  await expect(tab.locator("body")).not.toContainText(/In a tab|Ada/);
  for (const one of [tab, legal]) await expect.poll(() => kept(one)).toBeNull();
  await context.close();
});

test("another person who signs in doesn't get it, and the same one does", async ({
  page,
  browser,
}) => {
  await signUp(page, "whose-ada@example.com");
  const { url } = await makeFamily(page, "Whose");
  const ben = await someone(browser, "whose-ben@example.com", "Ben");
  const open = async () => {
    await ben.goto(url);
    await expect(button(ben, "Ask to join")).toBeVisible();
    // The session ends by itself.
    await ben.context().clearCookies();
    await ben.goto("/join");
    await expect(heading(ben, "Whose")).toBeVisible();
  };
  await open();
  await ben.goto("/signin?next=%2Fjoin");
  await signIn(ben, "whose-ben@example.com", ben.url());
  await expect(button(ben, "Ask to join")).toBeVisible();
  expect(await kept(ben)).toBe(tokenOf(url));

  await open();
  await signUpOnPages(ben, "whose-cleo@example.com", "Cleo");
  await ben.goto("/join");
  await expect(button(ben, "Scan a code")).toBeVisible();
  expect(await kept(ben)).toBeNull();
  await ben.close();
});

test("someone in the family hears it before they agree to anything", async ({ page, browser }) => {
  const { family, pages } = await familyOf(page, browser, "Already in", ["Grace"]);
  const [grace] = pages as [Page];
  await page.goto(family.url);
  await expect(page.getByText("You're already in this family.")).toBeVisible();
  await expect(page.getByLabel(AGREE)).toHaveCount(0);

  // Only whoever manages it can know that it is this one.
  await grace.goto(family.url);
  await expect(
    grace.getByText("You're already in a family called Already in that Ada manages."),
  ).toBeVisible();
  await expect(grace.getByRole("link", { name: "Open the family" })).toHaveAttribute(
    "href",
    `/family/${family.id}`,
  );
  // That is what most want, so it stands out, and asking doesn't.
  const DARK = "rgb(15, 42, 51)";
  await expect(grace.getByRole("link", { name: "Open the family" })).toHaveCSS(
    "background-color",
    DARK,
  );
  await expect(button(grace, "Ask to join")).not.toHaveCSS("background-color", DARK);
  // Another one with the same name is another one.
  const twin = await makeFamily(page, "Already in");
  await page.goto(twin.url);
  await page.getByRole("link", { name: "Open the family" }).click();
  await expect(page).toHaveURL(`${WEB}/family/${twin.id}`);
  await grace.close();
});

test("a second link in the same tab is not answered with the first request", async ({
  page,
  browser,
}) => {
  await signUp(page, "second-ada@example.com");
  const [first, second] = [await makeFamily(page, "One"), await makeFamily(page, "Two")];
  const ben = await someone(browser, "second-ben@example.com", "Ben");
  await ben.goto(first.url);
  await askToJoin(ben);
  await expect(ben.getByText("We asked Ada.")).toBeVisible();
  await ben.evaluate((to) => window.location.assign(to), second.url);
  await expect(heading(ben, "Two")).toBeVisible();
  await expect(ben.getByText("We asked Ada.")).toHaveCount(0);
  await askToJoin(ben);
  await expect(ben.getByText("We asked Ada.")).toBeVisible();
  // Nor is one that is cut off.
  await ben.evaluate(() => window.location.assign("/join#abc"));
  await expect(alert(ben)).toContainText("Part of this link is missing.");
  await ben.close();
});

for (const rest of ["abc\\", 'a"b', "%5C%22", "a\\u0041", "#", "€"]) {
  test(`what comes after the # may be anything: ${rest}`, async ({ page }) => {
    await page.goto("/");
    await page.goto(`/join#${rest}`);
    await expect(alert(page)).toContainText("Part of this link is missing.");
    await expect(page).toHaveURL(`${WEB}/join`);
    const { state, hash } = await page.evaluate(() => ({
      state: JSON.stringify(window.history.state),
      hash: window.location.hash,
    }));
    expect(hash).toBe("");
    expect(state).not.toContain("/join#");
  });
}

test("when no answer comes, nobody is told that nothing was sent or created", async ({
  page,
  browser,
}) => {
  await signUp(page, "unsure-ada@example.com");
  const { url } = await makeFamily(page, "Unsure");
  const ben = await someone(browser, "unsure-ben@example.com", "Ben");
  await ben.goto(url);
  await ben.route("**/api/families/requests", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await askToJoin(ben);
  await expect(alert(ben)).toContainText("We don't know if your request was sent.");
  await ben.unroute("**/api/families/requests");
  await settled(ben);
  await button(ben, "Ask to join").click();
  await expect(ben.getByText("We asked Ada.")).toBeVisible();

  // At sign-up there is no Family to look under yet.
  await ben.goto("/setup/family");
  // The request waits, and is no reason not to have a family of their own.
  await button(ben, "Back to the choices").click();
  await button(ben, "Create a family").click();
  await ben.getByLabel("Name of the family").fill("Perhaps");
  await settled(ben);
  await ben.getByLabel(AGREE).check();
  await ben.route("**/api/families", (route) => route.abort());
  await button(ben, "Create the family").click();
  await expect(alert(ben)).toHaveText(
    "We don't know if your family was created. If it was, you'll find it under Family once you're done here.",
  );
  await ben.close();
});
