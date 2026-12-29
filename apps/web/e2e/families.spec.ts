// Creating a family, joining one by its link, and parting, as people do it on the pages.

import { LEGAL } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { hardToRead } from "./contrast";
import { ask, familyOf, join, makeFamily, someone, tokenOf } from "./families";
import {
  agree,
  confirmEmail,
  fillDetails,
  finishLater,
  settled,
  signIn,
  signUp,
  test,
} from "./people";
import { watch } from "./watch";

const button = (on: Page | Locator, name: string | RegExp) =>
  on.getByRole("button", { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const main = (page: Page) => page.locator("main").innerText();
const AGREE = "I agree that this family sees my name and age";

/** The card of one person in the list of a family's page. */
const card = (page: Page, name: string) =>
  page.getByRole("region", { name: "People" }).getByRole("listitem").filter({ hasText: name });

async function openMore(page: Page, name: string) {
  await button(page, `More about ${name}`).click();
  return card(page, name);
}

async function press(page: Page, name: string | RegExp) {
  await settled(page);
  await button(page, name).click();
}

async function createOnPages(page: Page, name: string): Promise<string> {
  await page.getByLabel("Name of the family").fill(name);
  await settled(page);
  await page.getByLabel(AGREE).check();
  await button(page, "Create the family").click();
  return linkOf(page, name);
}

async function linkOf(page: Page, name: string): Promise<string> {
  await expect(heading(page, name)).toBeVisible();
  return page.getByLabel("Link", { exact: true }).inputValue();
}

test("from a new family to two people in it, by a link and without an account", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await signUp(page, "creates@example.com");
  await page.getByRole("link", { name: "Open Family" }).click();
  await expect(heading(page, "You're not in a family yet")).toBeVisible();
  await page.getByRole("link", { name: "Create a family" }).click();
  const url = await createOnPages(page, "The Lovelaces");
  expect(url).toMatch(new RegExp(`^${WEB}/join#[\\w-]{43}$`));
  await expect(page.getByRole("img", { name: "Code to join the family" })).toBeVisible();
  await expect(page).not.toHaveTitle(/Lovelace/);

  // Someone without an account opens it.
  const context = await browser.newContext({ baseURL: WEB });
  const { urls, refused } = await watch(context);
  const sent: string[] = [];
  context.on("request", (req) => sent.push(`${req.url()} ${JSON.stringify(req.headers())}`));
  const other = await context.newPage();
  await other.goto(url);
  await expect(other).toHaveURL(`${WEB}/join`);
  await expect(heading(other, "The Lovelaces")).toBeVisible();
  await expect(other.getByText("Ada manages this family. One person is in it.")).toBeVisible();
  await other.getByRole("link", { name: "Create an account" }).click();
  await confirmEmail(other, "joins@example.com");
  // As a phone does after someone looked at their email.
  await other.reload();
  await fillDetails(other, { firstName: "Grace", dateOfBirth: "1990-02-03" });
  await agree(other);

  // Back at the Family step, with the family.
  await expect(other).toHaveURL(/\/setup\/family\?next=%2Fjoin$/);
  await expect(other.getByText("Your account, step 4 of 4")).toBeVisible();
  await expect(heading(other, "The Lovelaces")).toBeVisible();
  await expect(other.getByText("Ada sees your name and age, and then decides.")).toBeVisible();
  await expect(other.getByLabel(AGREE)).not.toBeChecked();
  await press(other, "Ask to join");
  await expect(other.getByText("Check this box if you agree.")).toBeVisible();
  await expect(other.getByLabel(AGREE)).toBeFocused();
  await settled(other);
  await other.getByLabel(AGREE).check();
  await button(other, "Ask to join").click();
  await expect(other.getByText("We asked Ada.")).toBeVisible();
  expect(await other.evaluate(() => window.sessionStorage.getItem("familia.join"))).toBeNull();
  await button(other, "Continue").click();
  // The request is sent. Now the health questions, and nothing of the link comes along.
  await expect(other).toHaveURL(`${WEB}/setup/health/1`);
  await expect(other.getByText("Your health, step 1 of 7")).toBeVisible();
  await finishLater(other);
  await expect(heading(other, "Hello, Grace")).toBeVisible();
  await other.goto("/family");
  await expect(heading(other, "Families you asked to join")).toBeVisible();
  await expect(other.getByText("The Lovelaces")).toBeVisible();

  // The creator hears of it on Home, and decides.
  await page.goto("/home");
  await expect(page.getByText("Someone asked to join The Lovelaces.")).toBeVisible();
  await expect(page.getByRole("navigation").getByRole("link", { name: "Family" })).toHaveText(
    "Family1 new",
  );
  await page.getByRole("link", { name: "Open the family" }).click();
  await expect(page.getByText("Grace", { exact: true })).toBeVisible();
  await expect(page.getByText(/^3\d years old$/)).toBeVisible();
  await expect(page.getByRole("navigation").getByText("new")).toHaveCount(0);
  await press(page, "Approve: Grace");
  await expect(page.getByRole("status")).toHaveText("Grace is now in the family.");

  await other.goto("/home");
  await expect(other.getByText("You're now in The Lovelaces.")).toBeVisible();
  await other.getByRole("link", { name: "Open the family" }).click();
  for (const [one, name] of [
    [page, "Grace"],
    [other, "Ada"],
  ] as const) {
    await expect(card(one, name)).toHaveCount(1);
    // A name and an age, and nothing else about them.
    expect((await card(one, name).innerText()).split(/\n+/)).toEqual([
      name,
      expect.stringMatching(/^\d\d years old$/),
      "More",
    ]);
    expect(await main(one)).not.toMatch(/1985|1990|@example|\bUS\b|United States/);
  }
  // No total, or someone hidden by a block would stand out.
  expect(await main(other)).not.toMatch(/\b(2|two) (people|members)|people are in/i);

  // The secret was in no address and no header, also not where the page came from.
  const token = tokenOf(url);
  expect(urls.length).toBeGreaterThan(20);
  expect(sent.filter((request) => request.includes(token))).toEqual([]);
  expect(refused).toEqual([]);
  await context.close();
});

test("the link leaves the address at once, and never comes back into it", async ({
  page,
  browser,
}) => {
  await signUp(page, "address@example.com");
  const { url } = await makeFamily(page, "Address");
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto("/");
  await other.goto(url);
  await expect(heading(other, "Address")).toBeVisible();
  const token = tokenOf(url);
  const clean = async () => {
    await expect(heading(other, "Address")).toBeVisible();
    expect(await other.evaluate(() => window.location.href)).toBe(`${WEB}/join`);
    expect(await other.title()).not.toContain(token);
    expect(await other.evaluate(() => JSON.stringify(window.history.state))).not.toContain(token);
  };
  await clean();
  await other.goBack();
  await expect(other).toHaveURL(`${WEB}/`);
  await other.goForward();
  await clean();
  await other.reload();
  await clean();

  // Another link in the same tab takes its place.
  const second = await makeFamily(page, "Second");
  await other.evaluate((to) => window.location.assign(to), second.url);
  await expect(heading(other, "Second")).toBeVisible();
  await expect(other).toHaveURL(`${WEB}/join`);

  await button(other, "Not now").click();
  await expect(other).toHaveURL(`${WEB}/`);
  await other.goto("/join");
  await expect(button(other, "Scan a code")).toBeVisible();
  await other.close();
});

test("a link that doesn't work, or only part of one, says so and offers another way", async ({
  page,
}) => {
  await page.goto(`/join#${"x".repeat(43)}`);
  await expect(page.locator("main").getByRole("alert")).toHaveText(
    "This link doesn't work, or not any more. Ask for a new one.",
  );
  await expect(page.getByLabel("Link to the family")).toBeVisible();
  await page.goto("/");
  await page.goto("/join#abc");
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "Part of this link is missing.",
  );
  await expect(page).toHaveURL(`${WEB}/join`);
});

test("someone whose session has ended still sees what the link opens", async ({
  page,
  browser,
}) => {
  await signUp(page, "ended-session@example.com");
  const { url } = await makeFamily(page, "Still here");
  const other = await someone(browser, "ended-session-other@example.com", "Grace");
  // Ended on the server, with the cookie still here.
  const cookies = await other.context().cookies();
  await other.goto("/home");
  await button(other, "Sign out").click();
  await expect(other).toHaveURL(/\/signin/);
  await other.context().clearCookies();
  await other.context().addCookies(cookies);
  await other.goto("about:blank");
  await other.goto(url);
  await expect(heading(other, "Still here")).toBeVisible();
  await expect(other.getByText("To join, you need an account.")).toBeVisible();
  await other.getByRole("link", { name: "Sign in" }).click();
  await expect(other).toHaveURL(/\/signin\?next=/);
  await signIn(other, "ended-session-other@example.com", other.url());
  await expect(other).toHaveURL(`${WEB}/join`);
  await expect(button(other, "Ask to join")).toBeVisible();
  await other.close();
});

test("who is in the family already is told so, and led there", async ({ page }) => {
  await signUp(page, "own-link@example.com");
  const { id, url } = await makeFamily(page, "Mine");
  await page.goto(url);
  await expect(page.getByText("You're already in this family.")).toBeVisible();
  await page.getByRole("link", { name: "Open the family" }).click();
  await expect(page).toHaveURL(`${WEB}/family/${id}`);
});

test("someone who is declined hears that, and can't ask again with that link", async ({
  page,
  browser,
}) => {
  const other = await someone(browser, "declined-other@example.com", "Grace");
  await signUp(page, "declines-one@example.com");
  const family = await makeFamily(page, "Declining");
  await ask(other, family);
  await page.goto(`/family/${family.id}`);
  await press(page, "Decline: Grace");
  await expect(page.getByRole("status")).toContainText("You declined.");
  await expect(heading(page, "Asking to join")).toHaveCount(0);

  await other.goto("/home");
  await expect(other.getByText("Your request to join a family was not accepted.")).toBeVisible();
  await press(other, /^Got it: /);
  await expect(other.getByText("was not accepted")).toHaveCount(0);
  await expect(other.getByRole("navigation").getByText("new")).toHaveCount(0);
  await other.goto(family.url);
  await settled(other);
  await other.getByLabel(AGREE).check();
  await button(other, "Ask to join").click();
  await expect(other.locator("main").getByRole("alert")).toHaveText(
    "Your request was not accepted. You can't ask again with this link.",
  );
  await other.close();
});

test("a request can be taken back", async ({ page, browser }) => {
  const other = await someone(browser, "takes-back-other@example.com", "Grace");
  await signUp(page, "takes-back@example.com");
  const family = await makeFamily(page, "Taken back");
  await ask(other, family);
  await other.goto("/family");
  await press(other, "Take back: Taken back");
  await expect(heading(other, "Take back your request?")).toBeFocused();
  await press(other, "Take back");
  await expect(other.getByRole("status")).toHaveText("Your request is taken back.");
  await expect(heading(other, "Families you asked to join")).toHaveCount(0);
  await page.goto(`/family/${family.id}`);
  await expect(heading(page, "People")).toBeVisible();
  await expect(heading(page, "Asking to join")).toHaveCount(0);
  await other.close();
});

test("the link can be copied, shown large, replaced and switched off", async ({
  page,
  context,
  browser,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signUp(page, "link-care@example.com");
  const { id, url } = await makeFamily(page, "Links");
  await page.goto(`/family/${id}`);
  await button(page, "Copy the link").click();
  await expect(page.getByRole("status")).toHaveText("Copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  await button(page, "Show the code large").click();
  const dialog = page.getByRole("dialog", { name: "Code to join the family" });
  await expect(dialog.getByRole("img")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button(page, "Show the code large")).toBeFocused();

  const field = page.getByLabel("Link", { exact: true });
  await press(page, "Replace the link");
  await expect(page.getByText("This link and its code stop working at once.")).toBeVisible();
  await press(page, "Replace the link");
  await expect(page.getByRole("status")).toContainText("This is the new link.");
  const newer = await field.inputValue();
  expect(newer).not.toBe(url);
  const other = await browser.newPage({ baseURL: WEB });
  await other.goto(url);
  await expect(other.getByText("This link doesn't work, or not any more.")).toBeVisible();

  await press(page, "Switch the link off");
  await press(page, "Switch the link off");
  await expect(page.getByRole("status")).toHaveText("The link is off.");
  await expect(field).toHaveCount(0);
  await expect(button(page, "Make a link")).toBeVisible();
  await other.goto("about:blank");
  await other.goto(newer);
  await expect(other.getByText("This link doesn't work, or not any more.")).toBeVisible();
  await button(page, "Make a link").click();
  await expect(field).toHaveValue(/#[\w-]{43}$/);
  await other.close();
});

test("one says how they are related, and the other confirms or chooses", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Related", ["Grace"]);
  const [other] = pages as [Page];
  await page.goto(`/family/${family.id}`);
  const grace = await openMore(page, "Grace");
  await button(grace, "What is Grace to you?").click();
  const field = grace.getByLabel("What is Grace to you?");
  await expect(field).toBeFocused();
  await expect(grace.getByText("Only Grace can see this answer.")).toBeVisible();
  await field.selectOption("Parent");
  await grace.getByLabel("Are you related by blood? (optional)").selectOption("Yes");
  // It is a draft: another page and back, and it is still there.
  await page.getByRole("navigation").getByRole("link", { name: "Home" }).click();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await page.goBack();
  await openMore(page, "Grace");
  await button(grace, "What is Grace to you?").click();
  await expect(field).toHaveValue("parent");
  await button(grace, "Save").click();
  await expect(grace.getByText("Parent", { exact: true })).toBeVisible();

  await other.goto(`/family/${family.id}`);
  const ada = card(other, "Ada");
  await expect(ada.getByText("Ada said what you are to them: Parent.")).toBeVisible();
  // Nothing is filled in for them, and nothing hints at the answer about blood.
  expect(await main(other)).not.toMatch(/blood/i);
  await other.reload();
  await expect(button(ada, "Ada is to me: Child")).toBeVisible();
  await press(other, "Ada is to me: Child");
  await expect(ada.getByText("Child", { exact: true })).toBeVisible();
  await expect(button(ada, "Ada is to me: Child")).toHaveCount(0);

  // Muting needs no relationship, and the other one doesn't hear of it.
  await button(ada, "More about Ada").click();
  await button(ada, "Turn off alerts from Ada").click();
  await expect(ada.getByRole("status")).toContainText("We don't tell them.");
  await expect(button(ada, "Turn on alerts from Ada")).toBeVisible();
  await page.reload();
  expect(await main(page)).not.toMatch(/alerts (are )?off|turned off/i);
  await other.close();
});

test("a member leaves, and the others see that for a while without a reason", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Leaving", ["Grace"]);
  const [other] = pages as [Page];
  await other.goto(`/family/${family.id}`);
  await press(other, "Leave this family");
  await expect(heading(other, "Leave Leaving?")).toBeFocused();
  await settled(other);
  await button(other, "Stay").click();
  await expect(card(other, "Ada")).toHaveCount(1);
  await press(other, "Leave this family");
  await press(other, "Leave");
  await expect(other.getByRole("status")).toHaveText("You left the family.");
  await other.getByRole("link", { name: "Go to Family" }).click();
  await expect(heading(other, "You're not in a family yet")).toBeVisible();

  await page.goto(`/family/${family.id}`);
  await expect(card(page, "Grace")).toContainText("Grace is no longer in this family.");
  await expect(card(page, "Grace")).not.toContainText("years old");
  await other.close();
});

test("whoever manages it removes someone, and the old link stops working", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Removing", ["Grace"]);
  const [other] = pages as [Page];
  await other.goto(`/family/${family.id}`);
  await openMore(other, "Ada");
  await expect(button(other, "Remove Ada")).toHaveCount(0);
  await page.goto(`/family/${family.id}`);
  await openMore(page, "Grace");
  await press(page, "Remove Grace");
  await expect(heading(page, "Remove Grace?")).toBeFocused();
  await press(page, "Remove");
  await expect(page.getByRole("status")).toContainText("The link is a new one");
  await expect(card(page, "Grace")).toContainText("Grace is no longer in this family.");
  await other.reload();
  await expect(other.getByText("You're not in this family, or not any more.")).toBeVisible();
  await other.goto(family.url);
  await expect(other.getByText("This link doesn't work, or not any more.")).toBeVisible();
  await other.close();
});

test("handing over needs both, and then the first one can leave", async ({ page, browser }) => {
  const { family, pages } = await familyOf(page, browser, "Handing over", ["Grace"]);
  const [other] = pages as [Page];
  await page.goto(`/family/${family.id}`);
  await expect(button(page, "Leave this family")).toHaveCount(0);
  await expect(page.getByText("To leave it, first hand it over")).toBeVisible();
  await page.getByLabel("Who should take over?").selectOption("Grace");
  await press(page, "Hand over");
  await press(page, "Ask");
  await expect(page.getByRole("status")).toContainText("We asked Grace.");

  await other.goto("/home");
  await expect(other.getByText("Ada asks you to take over Handing over.")).toBeVisible();
  await other.getByRole("link", { name: "Open the family" }).first().click();
  await expect(heading(other, "Ada asks you to take over")).toBeVisible();
  await press(other, "Take over");
  await expect(other.getByRole("status")).toHaveText("You now manage this family.");
  await expect(heading(other, "Invite people")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Grace manages this family.")).toBeVisible();
  await press(page, "Leave this family");
  await press(page, "Leave");
  await expect(page.getByRole("status")).toHaveText("You left the family.");
  await other.close();
});

test("closing ends it for everyone, who are told", async ({ page, browser }) => {
  const { family, pages } = await familyOf(page, browser, "Closing", ["Grace"]);
  const [other] = pages as [Page];
  await page.goto(`/family/${family.id}`);
  await press(page, "Close this family");
  await expect(page.getByText("You can't undo this.")).toBeVisible();
  await press(page, "Close it");
  await expect(page.getByRole("status")).toHaveText("The family is closed.");
  await other.goto("/family");
  await expect(other.getByText("A family you were in was closed.")).toBeVisible();
  await expect(heading(other, "You're not in a family yet")).toBeVisible();
  await other.close();
});

test("the second tap of a double tap does nothing that others notice", async ({
  page,
  browser,
}) => {
  const { family } = await familyOf(page, browser, "Double tap", ["Grace"]);
  const asks = [
    await someone(browser, "double-tap-one@example.com", "Ben"),
    await someone(browser, "double-tap-two@example.com", "Cleo"),
  ];
  for (const other of asks) await ask(other, family);
  const changes: string[] = [];
  page.on("request", (req) => {
    if (req.method() !== "GET") changes.push(`${req.method()} ${new URL(req.url()).pathname}`);
  });
  await page.goto(`/family/${family.id}`);

  /** Two taps in the same place, the second one where the next step has its buttons. */
  const twice = async (name: string | RegExp, then?: string) => {
    await settled(page);
    changes.length = 0;
    await button(page, name).click();
    if (then) await button(page, then).click({ timeout: 2_000 });
    await page.waitForTimeout(300);
  };
  // The next person's buttons move up to where these were.
  await settled(page);
  changes.length = 0;
  await button(page, "Approve: Ben").or(button(page, "Approve: Cleo")).first().click();
  await button(page, /^Approve: /)
    .first()
    .click();
  await expect(page.getByRole("status")).toContainText("is now in the family.");
  await page.waitForTimeout(300);
  expect(changes.filter((one) => /requests/.test(one))).toHaveLength(1);

  await twice("Close this family", "Close it");
  expect(changes).toEqual([]);
  await expect(heading(page, "Close Double tap?")).toBeVisible();
  for (const other of asks) await other.close();
});

test("by keyboard alone at 375 px: create, ask, approve and block", async ({ page, browser }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signUp(page, "keys-creator@example.com");
  const other = await someone(browser, "keys-other@example.com", "Grace");
  await other.setViewportSize({ width: 375, height: 667 });

  /** Tabs to what has this name, and presses it. */
  const go = async (on: Page, name: string, key = "Enter") => {
    await settled(on);
    const wanted = on.locator("main").getByText(name, { exact: true }).or(on.getByLabel(name));
    for (let i = 0; i < 40; i++) {
      if (await wanted.evaluateAll((all) => all.some((el) => el === document.activeElement))) {
        return on.keyboard.press(key);
      }
      await on.keyboard.press("Tab");
    }
    throw new Error(`Tab never reached ${name}`);
  };
  const fine = async (on: Page) => {
    expect(await on.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    expect(await hardToRead(on)).toEqual([]);
  };

  await page.goto("/family/new");
  await page.getByLabel("Name of the family").focus();
  await page.keyboard.type("Keys");
  await go(page, AGREE, "Space");
  await go(page, "Create the family");
  // The focus is on the title of the new page.
  await expect(heading(page, "Keys")).toBeFocused();
  await fine(page);
  const url = await page.getByLabel("Link", { exact: true }).inputValue();

  await other.goto(url);
  await go(other, AGREE, "Space");
  await fine(other);
  await go(other, "Ask to join");
  await expect(other.getByText("We asked Ada.")).toBeVisible();
  await expect(other.locator("main").getByRole("status")).toBeFocused();
  await fine(other);

  await page.reload();
  await go(page, "Approve: Grace");
  await expect(page.locator("main").getByRole("status")).toBeFocused();
  await go(page, "More about Grace");
  await go(page, "Block Grace");
  await expect(heading(page, "Block Grace?")).toBeFocused();
  await fine(page);
  await go(page, "Block");
  await expect(page.getByRole("status")).toContainText("You blocked Grace.");
  await expect(page.getByRole("status")).toBeFocused();
  await other.close();
});

test("when no answer comes, it doesn't say that nothing was created", async ({ page }) => {
  await signUp(page, "lost-answer@example.com");
  await page.goto("/family/new");
  await page.getByLabel("Name of the family").fill("Maybe");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await page.route("**/api/families", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Create the family" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "We don't know if your family was created. Look under Family first, before you try again.",
  );
  await page.unroute("**/api/families");
  await page.goto("/family");
  await expect(page.getByRole("link", { name: "Maybe" })).toBeVisible();
});

test("a family's name is a draft, and offline keeps it", async ({ page, context }) => {
  await signUp(page, "name-draft@example.com");
  await page.goto("/family/new");
  await press(page, "Create the family");
  await expect(page.getByText("Write a name for the family.")).toBeVisible();
  const name = page.getByLabel("Name of the family");
  await expect(name).toBeFocused();
  await name.fill("x".repeat(41));
  await press(page, "Create the family");
  await expect(page.locator("main").getByRole("alert")).toContainText("40");
  await name.fill("Kept");
  await page.getByRole("navigation").getByRole("link", { name: "Home" }).click();
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await page.goBack();
  await expect(name).toHaveValue("Kept");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await context.setOffline(true);
  await button(page, "Create the family").click();
  await expect(page.locator("main").getByRole("alert")).toContainText(/connection|offline/i);
  await expect(name).toHaveValue("Kept");
  await context.setOffline(false);
  await press(page, "Create the family");
  await expect(heading(page, "Kept")).toBeVisible();
});

test("the step after signing up offers all three, and none is needed", async ({ page }) => {
  await page.goto("/signup");
  await confirmEmail(page, "not-now@example.com");
  await fillDetails(page);
  await expect(page.getByText("Your account, step 3 of 4")).toBeVisible();
  await agree(page);
  await expect(page).toHaveURL(`${WEB}/setup/family`);
  await expect(heading(page, "Your family")).toBeFocused();
  await button(page, "Join a family").click();
  await expect(button(page, "Scan a code")).toBeVisible();
  await expect(page.getByLabel("Link to the family")).toBeVisible();
  await button(page, "Back to the choices").click();
  await button(page, "Create a family").click();
  await expect(page.getByLabel("Name of the family")).toBeVisible();
  await button(page, "Back to the choices").click();
  await button(page, "Not now").click();
  await expect(page.getByText("Your health, step 1 of 7")).toBeVisible();
  await finishLater(page);
  await expect(heading(page, "Hello, Ada")).toBeVisible();
  await expect(page).toHaveURL(`${WEB}/home`);
});

test("a family can be created in the step after signing up", async ({ page }) => {
  await signUp(page, "creates-at-once@example.com");
  await page.goto("/setup/family?next=%2Fhealth");
  await button(page, "Create a family").click();
  await page.getByLabel("Name of the family").fill("At once");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await button(page, "Create the family").click();
  // It says so before it goes on, and the questions about health lead on to the family.
  await expect(heading(page, "Your family is created")).toBeFocused();
  await expect(button(page, "Back to the choices")).toHaveCount(0);
  await press(page, "Continue");
  await expect(page.getByText("Your health, step 1 of 7")).toBeVisible();
  await finishLater(page);
  await linkOf(page, "At once");
  await expect(page).toHaveURL(new RegExp(`^${WEB}/family/[0-9a-f-]{36}$`));
});

test("the step after signing up knows the family that was created there", async ({ page }) => {
  await signUp(page, "created-before@example.com");
  await page.goto(`/setup/family?next=${encodeURIComponent("/records")}`);
  await button(page, "Create a family").click();
  await page.getByLabel("Name of the family").fill("Only once");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await button(page, "Create the family").click();
  await expect(heading(page, "Your family is created")).toBeFocused();

  const isKnown = async () => {
    await expect(heading(page, "Your family is created")).toBeVisible();
    await expect(page.getByText("Only once")).toBeVisible();
    await expect(button(page, "Create a family")).toHaveCount(0);
  };
  // If nobody can tell, it says so, and offers nothing that could make a second one.
  await page.route("**/api/families", (route) => route.abort());
  await page.reload();
  await expect(page.getByText("We couldn't check whether you have created")).toBeVisible();
  await expect(button(page, "Create a family")).toHaveCount(0);
  await expect(button(page, "Not now")).toBeVisible();
  await page.unroute("**/api/families");
  await button(page, "Try again").click();
  await isKnown();
  expect(await hardToRead(page)).toEqual([]);

  await press(page, "Continue");
  await expect(page.getByText("Your health, step 1 of 7")).toBeVisible();
  await page.goBack();
  await isKnown();
  await press(page, "Continue");
  await finishLater(page);
  await linkOf(page, "Only once");
});

test("the step after signing up finds a family whose answer was lost", async ({ page }) => {
  await signUp(page, "created-unheard@example.com");
  await page.goto("/setup/family");
  await button(page, "Create a family").click();
  await page.getByLabel("Name of the family").fill("Unheard");
  await settled(page);
  await page.getByLabel(AGREE).check();
  await page.route("**/api/families", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await button(page, "Create the family").click();
  await expect(page.getByText("We don't know if your family was created.")).toBeVisible();
  await page.unroute("**/api/families");
  await button(page, "Back to the choices").click();
  await expect(heading(page, "Your family is created")).toBeVisible();
  await expect(page.getByText("Unheard")).toBeVisible();
});

test("nobody goes back to the choices while a family is being created", async ({ page }) => {
  await signUp(page, "created-slowly@example.com");
  await page.goto("/setup/family");
  await button(page, "Create a family").click();
  const back = button(page, "Back to the choices");
  const create = async (name: string) => {
    await page.getByLabel("Name of the family").fill(name);
    await settled(page);
    await page.getByLabel(AGREE).check();
    await button(page, "Create the family").click();
  };
  // Without a connection they get the way back as soon as it is known.
  await page.route("**/api/families", (route) => route.abort());
  await create("Slow");
  await expect(page.getByText("We don't know if your family was created.")).toBeVisible();
  await expect(back).toBeEnabled();
  await page.unroute("**/api/families");

  let answer = () => {};
  const waits = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/families", async (route) => {
    if (route.request().method() === "POST") await waits;
    await route.continue();
  });
  await press(page, "Create the family");
  await expect(button(page, "Create the family")).toBeDisabled();
  await expect(back).toBeDisabled();
  answer();
  await expect(heading(page, "Your family is created")).toBeFocused();
  await expect(back).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Slow", { exact: true })).toHaveCount(1);
});

test("the step after signing up knows a request that waits", async ({ page, browser }) => {
  const creator = await someone(browser, "waited-for@example.com", "Grace");
  const { url } = await makeFamily(creator, "Waited for");
  await signUp(page, "waits-at-setup@example.com");
  await page.goto(`/setup/family?next=%2Faudit${new URL(url).hash}`);
  await settled(page);
  await page.getByLabel(AGREE).check();
  await button(page, "Ask to join").click();
  await expect(page.getByText("We asked Grace.")).toBeVisible();

  const isKnown = () => expect(page.getByText("You asked to join Waited for.")).toBeVisible();
  await page.reload();
  await isKnown();
  await expect(button(page, "Create a family")).toHaveCount(0);
  expect(await hardToRead(page)).toEqual([]);
  await button(page, "Continue").click();
  await expect(page.getByText("Your health, step 1 of 7")).toBeVisible();
  await page.goBack();
  await isKnown();
  // They may still want another one, and say so.
  await button(page, "Back to the choices").click();
  await expect(button(page, "Create a family")).toBeFocused();
  await button(page, "Not now").click();
  await finishLater(page);
  await expect(page).toHaveURL(`${WEB}/audit`);
  await creator.close();
});

test("the step after signing up knows a family that let them in meanwhile", async ({
  page,
  browser,
}) => {
  const creator = await someone(browser, "lets-in@example.com", "Grace");
  const family = await makeFamily(creator, "Let in");
  const other = await makeFamily(creator, "Still waiting");
  await signUp(page, "let-in-at-setup@example.com");
  await page.goto("/setup/family?next=%2Faudit");
  await join(creator, page, family);
  await page.reload();
  const joined = page.getByText("You're in Let in now.");
  await expect(joined).toBeVisible();
  await expect(button(page, "Create a family")).toHaveCount(0);
  await expect(button(page, "Join a family")).toHaveCount(0);
  expect(await hardToRead(page)).toEqual([]);

  await ask(page, other);
  await page.reload();
  await expect(joined).toBeVisible();
  await expect(page.getByText("You asked to join Still waiting.")).toBeVisible();
  // They may want one of their own too.
  await button(page, "Back to the choices").click();
  await expect(button(page, "Create a family")).toBeFocused();

  await page.reload();
  await button(page, "Continue").click();
  await expect(page.getByText("Your health, step 1 of 7")).toBeVisible();
  await finishLater(page);
  await expect(heading(page, "Let in")).toBeVisible();
  await expect(page).toHaveURL(`${WEB}/family/${family.id}`);
  await creator.close();
});

test("whoever came by a link can also skip it, and then it is gone", async ({ page, browser }) => {
  const creator = await someone(browser, "skipped-creator@example.com", "Grace");
  const { url } = await makeFamily(creator, "Skipped");
  await signUp(page, "skips-family@example.com");
  await page.goto(url);
  await expect(heading(page, "Skipped")).toBeVisible();
  await page.goto(`/setup/family?next=${encodeURIComponent("/join")}`);
  await expect(heading(page, "Skipped")).toBeVisible();
  await button(page, "Back to the choices").click();
  await button(page, "Not now").click();
  await finishLater(page);
  await expect(page).toHaveURL(`${WEB}/home`);
  expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
  // Signing out forgets one that still waits.
  await page.goto(url);
  await expect(heading(page, "Skipped")).toBeVisible();
  await page.goto("/home");
  await button(page, "Sign out").click();
  await expect(page).toHaveURL(/\/signin/);
  expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
  await creator.close();
});

test("the agreement about name and age is among the privacy choices, and ends there", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Withdrawn", ["Grace"]);
  const [other] = pages as [Page];
  await other.goto("/me/privacy");
  const part = other.getByRole("region", { name: LEGAL.family_name_age.title });
  await expect(part.getByText(`Version ${LEGAL.family_name_age.version}`)).toBeVisible();
  const [legal] = await Promise.all([
    other.waitForEvent("popup"),
    part.getByRole("link", { name: /^Read/ }).click(),
  ]);
  await expect(heading(legal, LEGAL.family_name_age.title)).toBeVisible();
  await legal.close();
  await settled(other);
  await button(part, "Withdraw this agreement").click();
  await expect(part.getByText("You then leave all your families")).toBeVisible();
  await settled(other);
  await button(part, "Yes, withdraw it").click();
  await expect(other.getByRole("status")).toContainText("You left all your families.");
  await expect(part).toHaveCount(0);
  await other.goto("/family");
  await expect(heading(other, "You're not in a family yet")).toBeVisible();
  await page.goto(`/family/${family.id}`);
  await expect(card(page, "Grace")).toContainText("no longer in this family");
  // Someone who never agreed sees nothing of it.
  const alone = await someone(browser, "never-agreed@example.com", "Cleo");
  await alone.goto("/me/privacy");
  await expect(heading(alone, LEGAL.health_data.title)).toBeVisible();
  await expect(alone.getByText(LEGAL.family_name_age.title)).toHaveCount(0);
  for (const one of [other, alone]) await one.close();
});

test("when something can't be saved, the page says why in our own words", async ({
  page,
  browser,
}) => {
  await signUp(page, "own-words@example.com");
  const other = await someone(browser, "own-words-other@example.com", "Grace");
  const { url } = await makeFamily(other, "Own words");
  await other.close();
  const alert = page.locator("main").getByRole("alert");
  await page.goto("/family/new");
  await page.getByLabel("Name of the family").fill("Another");
  await settled(page);
  await page.getByLabel(AGREE).check();
  for (const [status, error, words] of [
    [409, "too_many_families", "You're in 10 families"],
    [409, "text_changed", "The text about your name and age has changed."],
    [500, "raw", "We don't know if your family was created."],
    [400, "raw", "We couldn't create the family."],
  ] as const) {
    await page.route(/\/api\/families$/, (route) => route.fulfill({ status, json: { error } }));
    await settled(page);
    await button(page, "Create the family").click();
    await expect(alert).toContainText(words);
    await expect(alert).not.toContainText("raw");
    await page.unrouteAll();
  }
  await page.goto(url);
  await settled(page);
  await page.getByLabel(AGREE).check();
  await page.route(/\/families\/requests$/, (route) =>
    route.fulfill({ status: 409, json: { error: "family_full" } }),
  );
  await button(page, "Ask to join").click();
  await expect(alert).toHaveText("This family can't take anyone else right now.");
});

test("someone in no family is told nothing about it", async ({ page, browser }) => {
  const { family } = await familyOf(page, browser, "Private", []);
  const other = await someone(browser, "private-stranger@example.com", "Grace");
  for (const id of [family.id, "00000000-0000-4000-8000-000000000000", "x"]) {
    await other.goto(`/family/${id}`);
    await expect(other.getByText("You're not in this family, or not any more.")).toBeVisible();
    expect(await main(other)).not.toMatch(/Private|Ada/);
  }
  await other.close();
});
