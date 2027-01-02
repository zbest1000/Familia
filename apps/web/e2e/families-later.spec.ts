// What a page about families shows and says when things changed while it was open.

import { en } from "@familia/copy";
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

test("Cancel on a new alert leads the keyboard back to the button that opened it", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Not sent", ["Ben"]);
  await page.goto("/family");
  await button(page, "Send an alert").click();
  await page.getByLabel("What is it about?").fill("Checkup");
  await button(page, "Cancel").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Send an alert")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("What kind of alert?")).toBeFocused();
  await expect(page.getByLabel("What is it about?")).toHaveValue("");
  for (const one of pages) await one.close();
});

test("a new alert: told on Home and Family and in the bar, without what it is about", async ({
  page,
  browser,
}) => {
  const { pages } = await familyOf(page, browser, "Alerted", ["Ben"]);
  const [ben] = pages as [Page];
  const to = await idOf(ben);
  const alertBen = (type: string, topic: string) =>
    send(page, "POST", "family/alerts", { type, topic, recipientUserIds: [to] });
  const count = (n: number) =>
    ben.getByRole("navigation", { name: "Main" }).getByRole("link", { name: `Family ${n} new` });
  // The notice that Ben was let in stays, so that there is something else in the list.
  await ben.goto("/home");
  await expect(news(ben)).toContainText("You're now in Alerted.");
  await expect(count(1)).toBeVisible();

  // Left open, and looked at again.
  await away(ben, () => alertBen("general_health_update", "Zebra results"));
  const lines = news(ben).getByRole("listitem");
  await expect(lines).toHaveText([/You're now in Alerted\./, /^You have a new alert\./]);
  await expect(count(2)).toBeVisible();

  // An urgent one comes first, and only that shows it: someone else may see the screen.
  await away(ben, () => alertBen("emergency", "Zebra attack"));
  for (const path of ["/home", "/family"]) {
    await ben.goto(path);
    await expect(lines).toHaveText([/^You have 2 new alerts\./, /You're now in Alerted\./]);
    await expect(count(3)).toBeVisible();
    // Home has a link to the person's own emergency information, which is not about an alert.
    const shown = (await ben.locator("body").innerText()).replace(en["emergency.title"], "");
    expect(shown.replace(en["emergency.about"], "")).not.toMatch(
      /zebra|urgent|emergency|Ada shared/i,
    );
  }

  await lines.first().getByRole("link", { name: "See your alerts" }).click();
  await expect(ben.getByText("Marked as urgent")).toBeVisible();
  const read = ben.getByRole("button", { name: "Mark as read" });
  await expect(read).toHaveCount(2);
  // The inbox too shows one that came meanwhile, and stays as it is without an answer.
  await away(ben, () => alertBen("wellness_trend", "Third topic"));
  await expect(ben.getByText("Third topic")).toBeVisible();
  await ben.route("**/api/family/alerts/inbox", (route) => route.abort());
  await away(ben, () => Promise.resolve());
  await ben.waitForTimeout(500);
  await expect(ben.getByText("Third topic")).toBeVisible();
  await ben.unroute("**/api/family/alerts/inbox");

  await expect(count(4)).toBeVisible();
  for (const left of [2, 1, 0]) {
    await read.first().click();
    await expect(read).toHaveCount(left);
    await expect(count(left + 1)).toBeVisible();
  }
  await ben.goto("/home");
  await expect(lines).toHaveText([/You're now in Alerted\./]);

  // Nothing of an alert from someone muted.
  await send(ben, "PUT", `families/people/${await idOf(page)}/mute`, { muted: true });
  await alertBen("emergency", "Unheard");
  await ben.reload();
  await expect(lines).toHaveText([/You're now in Alerted\./]);
  await expect(count(1)).toBeVisible();
  await ben.close();
});
