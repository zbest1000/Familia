// Browsers keep whole pages for the Back button. None that is behind sign-in may
// come back with its data after the person signed out.

import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, WEB } from "../playwright.config";

import { SIGNED_IN, SIGNED_IN_FAMILY, withoutBanner } from "./pages";
import { confirmEmail, signUp, startSetup, test, turnOn } from "./people";

// Playwright turns this cache off, and the smaller browser that it uses by default
// does not have it.
test.use({
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] },
});

/**
 * Our pages are answered with `no-store`, so this browser never keeps them. Others
 * may all the same, as Safari does. Without that header, this one is like them.
 */
async function keepPages(page: Page): Promise<void> {
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const response = await route.fetch({ maxRedirects: 0 });
    const { "cache-control": control = "", ...headers } = response.headers();
    expect(control).toContain("no-store");
    await route.fulfill({ response, headers });
  });
}

type Seen = { fromCache: boolean; text: string };

const SEEN = "seen: ";

/**
 * Says what a page shows at the moment when the browser brings it back. Not kept in the
 * page: it may leave for a new one right away.
 */
const watch = (page: Page) =>
  page.evaluate((prefix) => {
    window.addEventListener("pageshow", (e) => {
      const seen = { fromCache: e.persisted, text: document.body.innerText };
      console.info(prefix + JSON.stringify(seen));
    });
  }, SEEN);

async function goBack(page: Page, path: string): Promise<Seen> {
  // Not page.goBack(), which waits for a load that does not happen.
  const said = page.waitForEvent("console", (message) => message.text().startsWith(SEEN));
  await page.evaluate(() => setTimeout(() => history.back()));
  const seen = JSON.parse((await said).text().slice(SEEN.length)) as Seen;
  expect(seen.fromCache, `${path} came from the cache`).toBe(true);
  return seen;
}

async function signOutAtHome(page: Page): Promise<void> {
  // Not with the link: that stays in the same page, and signing out then leaves nothing of it
  // for the browser to keep.
  await page.goto("/home");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin/);
}

test("the key and the recovery codes do not come back after signing out", async ({ page }) => {
  const email = "back-codes@example.com";
  await keepPages(page);
  await signUp(page, email);
  const { secret, recoveryCodes } = await startSetup(page, email);
  await watch(page);
  await signOutAtHome(page);
  const { text } = await goBack(page, "/me/security");
  for (const hidden of [secret.slice(0, 4), ...recoveryCodes]) expect(text).not.toContain(hidden);
  await expect(page).toHaveURL(/\/signin/);
});

test("new recovery codes do not come back either", async ({ page }) => {
  const email = "back-new@example.com";
  await keepPages(page);
  await signUp(page, email);
  await turnOn(page, email);
  await page.getByRole("button", { name: "Get new recovery codes" }).click();
  await expect(page.getByRole("listitem")).toHaveCount(10);
  const codes = await page.getByRole("listitem").allTextContents();
  await watch(page);
  await signOutAtHome(page);
  const { text } = await goBack(page, "/me/security");
  for (const code of codes) expect(text).not.toContain(code);
});

test("nor after going Home with the link, which stays in the same page", async ({ page }) => {
  const email = "back-link@example.com";
  await keepPages(page);
  await signUp(page, email);
  const { secret, recoveryCodes } = await startSetup(page, email);
  await watch(page);
  // The browser may load the page again instead, so that one says what it shows too.
  await page.addInitScript((prefix) => {
    window.addEventListener("pageshow", (e) => {
      const seen = { fromCache: e.persisted, text: document.body.innerText };
      console.info(prefix + JSON.stringify(seen));
    });
  }, SEEN);
  const nextSeen = () => page.waitForEvent("console", (message) => message.text().startsWith(SEEN));
  await page.getByRole("link", { name: "Home" }).click();
  // The sign-in page is a new one and speaks too. Going back before that would take its words
  // for those of the page behind it.
  const signedOut = nextSeen();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/);
  expect((await signedOut).text()).toContain("Welcome back");
  const said = nextSeen();
  await page.evaluate(() => setTimeout(() => history.back()));
  const { text } = JSON.parse((await said).text().slice(SEEN.length)) as Seen;
  expect(withoutBanner(text)).toBe("Loading…");
  await expect(page).toHaveURL(/\/signin\?next=/);
  const after = await page.locator("body").innerText();
  for (const hidden of [secret.slice(0, 4), ...recoveryCodes]) {
    expect(text + after).not.toContain(hidden);
  }
});

for (const [name, site, pages] of [
  ["off", NO_FAMILY_WEB, SIGNED_IN],
  ["on", WEB, [...SIGNED_IN, ...SIGNED_IN_FAMILY]],
] as const) {
  test.describe(`with family features ${name}`, () => {
    test.use({ baseURL: site });

    test("no page behind sign-in shows anything after the session ended", async ({ page }) => {
      test.setTimeout(90_000);
      expect(pages).toEqual(expect.arrayContaining(["/home", "/audit", "/me/security"]));
      expect(pages.includes("/family") && pages.includes("/inbox")).toBe(name === "on");
      const email = "back-all@example.com";
      await keepPages(page);
      await signUp(page, email, "Zebra");
      const cookies = await page.context().cookies();
      for (const path of pages) {
        await page.context().addCookies(cookies);
        await page.goto(path);
        await expect(page).toHaveURL(`${site}${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await watch(page);
        await page.goto("/signin?away");
        // As if it was signed out from another device.
        await page.context().clearCookies();
        const { text } = await goBack(page, path);
        expect(withoutBanner(text), path).toBe("Loading…");
        await expect(page).toHaveURL(/\/signin/);
      }
    });
  });
}

test("someone who is still signed in finds the page again", async ({ page }) => {
  await keepPages(page);
  await signUp(page, "back-in@example.com");
  await page.goto("/records/medications");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await watch(page);
  await page.goto("/signin");
  await goBack(page, "/records/medications");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await expect(page).toHaveURL(/\/records\/medications/);
});

test("going back without a connection offers to try again", async ({ page }) => {
  await keepPages(page);
  await signUp(page, "back-offline@example.com");
  await page.goto("/records/medications");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await watch(page);
  await page.goto("/signin");
  await page.context().setOffline(true);
  await goBack(page, "/records/medications");
  const again = page.getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible({ timeout: 15_000 });
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Loading")).toBeVisible();
  await expect(again).toBeFocused({ timeout: 15_000 });
  await page.context().setOffline(false);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
});

test("what someone typed to sign up does not come back", async ({ page }) => {
  await keepPages(page);
  await page.goto("/signup");
  await page.getByLabel("Email").fill("half-typed@example.com");
  await watch(page);
  await page.goto("/signin");
  await goBack(page, "/signup");
  await expect(page.getByLabel("Email")).toHaveValue("");

  await confirmEmail(page, "back-details@example.com");
  await page.getByLabel("First name").fill("Ada");
  await watch(page);
  await page.goto("/signin");
  await goBack(page, "/signup/details");
  await expect(page.getByLabel("First name")).toHaveValue("");
});
