// Two people, one browser. All its tabs share one session, so a page that was opened
// for the first person is still there when the second one is signed in. Nothing that
// the first one typed may be saved for the second, and nothing may be shown to them.

import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";

import { WEB } from "../playwright.config";

import { tap } from "./check-in";
import { inGroups, SIGNED_IN, SIGNED_IN_FAMILY } from "./pages";
import { connect, control, settled, signIn, signUp, signUpOnPages, test } from "./people";

const NOBODY = {
  checkIns: [],
  medications: [],
  conditions: [],
  allergies: [],
  vaccines: [],
  visits: [],
  results: [],
  documents: [],
  alerts: 0,
  packets: 0,
};
const recordsOf = async (email: string) =>
  JSON.parse(await control("records", email)) as typeof NOBODY;

const notice = (page: Page) =>
  page.getByRole("heading", { name: "Someone else is signed in on this browser now" });
const stored = (page: Page) =>
  page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);

/** Clicks, and waits until the API has answered. */
const sendsWith = (page: Page, button: Locator) =>
  Promise.all([page.waitForResponse("**/api/health/**"), button.click()]);

/** Tabs hear of each other, unless this is called on the one that should not. */
const makeDeaf = (page: Page) =>
  page.addInitScript(() => Reflect.deleteProperty(window, "BroadcastChannel"));

async function openSecondTab(context: BrowserContext, path: string): Promise<Page> {
  const tab = await context.newPage();
  await tab.goto(path);
  return tab;
}

// The reviewer's two cases, each with tabs that hear of each other and with tabs that
// do not, as when the browser put the tab to sleep. Then the API is what stops it.
for (const hears of [true, false]) {
  test.describe(hears ? "a tab that hears of it" : "a tab that does not hear of it", () => {
    test("Bob signs up while Ada's check-in is open", async ({ page, context }) => {
      const [ada, bob] = [`ada-a-${hears}@example.com`, `bob-a-${hears}@example.com`];
      await signUp(page, ada);
      if (!hears) await makeDeaf(page);
      await page.goto("/checkin");
      await tap(page, "Pain", 7);
      await page.locator("textarea").fill("Ada's private note");
      const save = page.getByRole("button", { name: "Save check-in" });

      const other = await context.newPage();
      await signUpOnPages(other, bob, "Bob");
      if (!hears) await sendsWith(page, save);
      expect(await recordsOf(bob)).toEqual(NOBODY);

      await expect(notice(page)).toBeVisible();
      await expect(save).toHaveCount(0);
      expect(await page.content()).not.toContain("private note");
      expect(await page.locator("body").innerText()).not.toMatch(/Ada|Bob|@/);
      expect(await stored(page)).toEqual([]);
      expect(await recordsOf(bob)).toEqual(NOBODY);
      expect(await recordsOf(ada)).toEqual(NOBODY);

      // The way on.
      await page.getByRole("link", { name: "Go to the home page" }).click();
      await expect(page.getByRole("heading", { name: "Hello, Bob" })).toBeVisible();
    });

    test("Ada signs out in one tab, and Bob signs up there", async ({ page, context }) => {
      const [ada, bob] = [`ada-b-${hears}@example.com`, `bob-b-${hears}@example.com`];
      await signUp(page, ada);
      const second = await context.newPage();
      if (!hears) await makeDeaf(second);
      await second.goto("/records/medications/new");
      await second.getByLabel("Name", { exact: true }).fill("Lithium");

      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(`${WEB}/signin`);
      if (hears) {
        await expect(second.getByText("You've been signed out.")).toBeVisible();
        expect(await second.content()).not.toContain("Lithium");
      }
      await signUp(page, bob, "Bob");
      if (!hears) {
        await sendsWith(second, second.getByRole("button", { name: "Save" }));
        expect(await recordsOf(bob)).toEqual(NOBODY);
        await expect(notice(second)).toBeVisible();
        expect(await second.content()).not.toContain("Lithium");
      }
      expect(await recordsOf(bob)).toEqual(NOBODY);
      expect(await recordsOf(ada)).toEqual(NOBODY);
    });
  });
}

test("no kind of request reaches the other person's record", async ({ page, context, browser }) => {
  test.setTimeout(90_000);
  const [ada, bob] = ["ada-all@example.com", "bob-all@example.com"];
  await makeDeaf(page);
  await signUp(page, ada);
  const cookies = await context.cookies();

  const pdf = { name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") };
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const acts: Record<string, () => Promise<unknown>> = {
    "/records/documents": async () => {
      await page.getByLabel("File (a PDF or a photo)").setInputFiles(pdf);
      return () => button("Upload").click();
    },
    "/packet": async () => () => button("Generate PDF").click(),
    "/family": async () => {
      await settled(page);
      return () => page.getByRole("button", { name: /^Agree/ }).click();
    },
    "/me/security": async () => () => button("Set up the second step").click(),
    "/home": async () => () => button("Sign out").click(),
  };
  // Signed in elsewhere, so that Ada's session goes on and can be used for each page.
  const other = await browser.newPage();
  await signUp(other, bob, "Bob");
  await connect(ada, bob, { proposed: "1" });
  const bobs = await other.context().cookies();
  const downloads: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));

  for (const [path, prepare] of Object.entries(acts)) {
    await context.addCookies(cookies);
    await page.goto(path);
    await expect(page.getByText("Loading…")).toHaveCount(0);
    // Or a request of the page itself finds out before the one that is tried here.
    await page.waitForLoadState("networkidle");
    const act = (await prepare()) as () => Promise<void>;
    await context.addCookies(bobs);
    await act();
    await expect(notice(page), path).toBeVisible();
  }
  expect(downloads).toEqual([]);
  expect(await recordsOf(bob)).toEqual(NOBODY);
  // And they are still signed in.
  await other.reload();
  await expect(other.getByRole("heading", { name: "Hello, Bob" })).toBeVisible();
  await other.close();
});

const OPEN = [...SIGNED_IN, ...SIGNED_IN_FAMILY].filter((path) => path !== "/home");
for (const [i, group] of inGroups(OPEN).entries()) {
  test(`every open page is empty as soon as someone signs out: ${group[0]} to ${group.at(-1)}`, async ({
    page,
    context,
  }) => {
    await signUp(page, `ada-tabs-${i}@example.com`, "Zebra");
    const tabs = [];
    for (const path of group) {
      const tab = await openSecondTab(context, path);
      await expect(tab.getByRole("heading", { level: 1 })).toBeVisible();
      tabs.push(tab);
    }
    await page.getByRole("button", { name: "Sign out" }).click();
    for (const tab of tabs) await expect(tab).toHaveURL(/\/signin\?next=.*reason=signed-out/);
  });
}

test("a tab that is looked at again checks who is signed in", async ({ page, context }) => {
  await makeDeaf(page);
  await signUp(page, "ada-look@example.com");
  await page.goto("/records/medications/new");
  await page.getByLabel("Name", { exact: true }).fill("Lithium");
  const look = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  // Nobody else: nothing is lost, also without a connection.
  await look();
  await context.setOffline(true);
  await look();
  await page.waitForTimeout(500);
  await context.setOffline(false);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Lithium");

  const other = await context.newPage();
  await signUpOnPages(other, "bob-look@example.com", "Bob");
  await look();
  await expect(notice(page)).toBeVisible();
  await expect(notice(page)).toBeFocused();
});

test("the first person can sign in again, and starts afresh", async ({ page, context }) => {
  const ada = "ada-again@example.com";
  await signUp(page, ada);
  await page.goto("/checkin");
  await page.locator("textarea").fill("Not saved");
  const other = await context.newPage();
  await signUpOnPages(other, "bob-again@example.com", "Bob");
  await expect(notice(page)).toBeVisible();
  await signIn(other, ada);
  await expect(page.locator("textarea")).toHaveValue("");
});

test("half a sign-up does not stay for the next person", async ({ page, context }) => {
  await page.goto("/signup");
  await page.getByLabel("Email").fill("ada-half@example.com");
  const other = await context.newPage();
  await signUpOnPages(other, "bob-half@example.com", "Bob");
  await expect(page.getByLabel("Email")).toHaveValue("");
});
