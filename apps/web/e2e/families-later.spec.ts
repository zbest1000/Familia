// What a page about families shows and says when things changed while it was open.

import { expect, type Locator, type Page } from "@playwright/test";

import { ask, familyOf, idOf, join, makeFamily, send, someone, type Family } from "./families";
import { settled, signUp, test } from "./people";

const button = (on: Page | Locator, name: string | RegExp) =>
  on.getByRole("button", { name, exact: true });
const news = (page: Page) => page.getByRole("region", { name: "New in your families" });
const badge = (page: Page) =>
  page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Family 1 new" });
const status = (page: Page) => page.locator("main").getByRole("status");
const alert = (page: Page) => page.locator("main").getByRole("alert");

const look = (page: Page, visibility: "hidden" | "visible") =>
  page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { value, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visibility);
/** Someone goes to another tab, and back once this has happened. */
async function away(page: Page, meanwhile: () => Promise<unknown>) {
  await look(page, "hidden");
  await meanwhile();
  await look(page, "visible");
}

async function press(page: Page, name: string | RegExp) {
  await settled(page);
  await button(page, name).click();
}

const requestsOf = (page: Page, { id }: Family) =>
  send<{ id: string }[]>(page, "GET", `families/${id}/requests`);
const unseen = async (page: Page) =>
  (await send<{ unseen: number }>(page, "GET", "notices")).unseen;

for (const [name, path] of [
  ["Home", "/home"],
  ["Family", "/family"],
] as const) {
  test(`${name}, left open: a request, being let in and an offer are all told`, async ({
    page,
    browser,
  }) => {
    const id = `later-${name.toLowerCase()}`;
    await signUp(page, `${id}-ada@example.com`);
    const family = await makeFamily(page, "Later");
    const ben = await someone(browser, `${id}-ben@example.com`, "Ben");
    for (const one of [page, ben]) {
      await one.goto(path);
      await one.waitForLoadState("networkidle");
    }

    await away(page, () => ask(ben, family));
    await expect(news(page)).toContainText("Someone asked to join Later.");
    await expect(badge(page)).toBeVisible();
    // It is new until someone opens it.
    expect(await unseen(page)).toBe(1);

    const [request] = await requestsOf(page, family);
    await away(ben, () =>
      send(page, "POST", `families/${family.id}/requests/${request?.id}`, { approve: true }),
    );
    await expect(news(ben)).toContainText("Later");
    await expect(badge(ben)).toBeVisible();
    if (path === "/family") await expect(ben.getByRole("link", { name: "Later" })).toBeVisible();
    await ben.reload();
    await expect(news(ben)).toContainText("Later");
    await press(ben, /^Got it: /);
    await expect(news(ben)).toHaveCount(0);

    const benId = await idOf(ben);
    await away(ben, () => send(page, "POST", `families/${family.id}/handover`, { userId: benId }));
    await expect(news(ben)).toContainText("Ada");
    await expect(badge(ben)).toBeVisible();
    expect(await unseen(ben)).toBe(1);
    await ben.close();
  });
}

test("a family's page, left open: it shows a request and an offer, and only then are they seen", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Open page", ["Ben"]);
  const [ben] = pages as [Page];
  const cleo = await someone(browser, "open-page-cleo@example.com", "Cleo");
  for (const one of [page, ben]) {
    await one.goto(`/family/${family.id}`);
    await expect(one.getByRole("region", { name: "People", exact: true })).toBeVisible();
    await one.waitForLoadState("networkidle");
  }
  await expect.poll(() => unseen(ben)).toBe(0);

  await look(page, "hidden");
  await ask(cleo, family);
  // The page can't be loaded: nothing may count as seen.
  await page.route("**/api/families/*/requests", (route) => route.abort());
  await look(page, "visible");
  await expect(badge(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(await unseen(page)).toBe(1);
  await page.unroute("**/api/families/*/requests");
  await away(page, () => Promise.resolve());
  await expect(page.getByRole("region", { name: "Asking to join" })).toContainText("Cleo");
  await expect.poll(() => unseen(page)).toBe(0);
  await expect(badge(page)).toHaveCount(0);

  const userId = await idOf(ben);
  await away(ben, () => send(page, "POST", `families/${family.id}/handover`, { userId }));
  await expect(ben.getByRole("heading", { name: "Ada asks you to take over" })).toBeVisible();
  await expect.poll(() => unseen(ben)).toBe(0);
  for (const one of [ben, cleo]) await one.close();
});

test("a page that is out of date says what is true", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { family, pages } = await familyOf(page, browser, "Out of date", ["Ben", "Cleo", "Dan"]);
  const [ben, cleo, dan] = pages as [Page, Page, Page];
  for (const one of [page, dan]) {
    await one.goto(`/family/${family.id}`);
    await expect(one.getByRole("region", { name: "People", exact: true })).toBeVisible();
  }

  // Removing someone who has just left.
  await press(page, "More about Ben");
  await press(page, "Remove Ben");
  await send(ben, "DELETE", `families/${family.id}/me`);
  await press(page, "Remove");
  await expect(alert(page)).toHaveText("Ben has already left.");
  await expect(button(page, "Remove Ben")).toHaveCount(0);

  // Asking someone who has just left to take over.
  await page.getByLabel("Who should take over?").selectOption("Cleo");
  await press(page, "Hand over");
  await send(cleo, "DELETE", `families/${family.id}/me`);
  await press(page, "Ask");
  await expect(alert(page)).toHaveText("Cleo has already left.");

  // The link was switched off somewhere else.
  await press(page, "Switch the link off");
  await send(page, "DELETE", `families/${family.id}/link`);
  await press(page, "Switch the link off");
  await expect(page.locator("main")).toContainText("The link is off.");
  await expect(button(page, "Make a link")).toBeVisible();

  // Someone else manages it now.
  await press(page, "Close this family");
  const danId = await idOf(dan);
  await send(page, "POST", `families/${family.id}/handover`, { userId: danId });
  const [{ offerId }] = await send<[{ offerId: string }]>(dan, "GET", "families");
  await send(dan, "POST", `families/handovers/${offerId}`, { accept: true });
  await press(page, "Close it");
  await expect(alert(page)).toHaveText("You don't manage this family any more.");
  await expect(button(page, "Leave this family")).toBeVisible();

  // Leaving one that was closed.
  await press(page, "Leave this family");
  await send(dan, "DELETE", `families/${family.id}`);
  await press(page, "Leave");
  await expect(status(page)).toHaveText("You're not in this family any more.");
  await expect(status(page)).toBeFocused();

  // And just by looking at the tab again.
  await away(dan, () => Promise.resolve());
  await expect(status(dan)).toHaveText("You're not in this family any more.");
  // Unlike a family that they were never in.
  await dan.goto("/family/00000000-0000-4000-8000-000000000000");
  await expect(status(dan)).toHaveText("You're not in this family, or not any more.");
  for (const one of pages) await one.close();
});

test("coming back to a tab keeps what was being written", async ({ page, browser }) => {
  const { family, pages } = await familyOf(page, browser, "Kept words", ["Ben"]);
  await page.goto("/family");
  await button(page, "Send an alert").click();
  await page.getByLabel("What is it about?").fill("Checkup");
  const cleo = await someone(browser, "kept-words-cleo@example.com", "Cleo");
  await away(page, () => join(page, cleo, family));
  await expect(page.getByRole("checkbox", { name: "Cleo" })).toBeVisible();
  await expect(page.getByLabel("What is it about?")).toHaveValue("Checkup");
  // Without an answer, the page stays as it is.
  await page.route("**/api/blocks", (route) => route.abort());
  await away(page, () => Promise.resolve());
  await page.waitForTimeout(500);
  await expect(page.getByLabel("What is it about?")).toHaveValue("Checkup");
  for (const one of [...pages, cleo]) await one.close();
});
