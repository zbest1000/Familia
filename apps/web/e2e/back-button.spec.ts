// Browsers keep whole pages for the Back button. None that is behind sign-in may
// come back with its data after the person signed out.

import { expect, type Page } from "@playwright/test";

import { signUp, startSetup, test, turnOn } from "./people";

// Playwright turns this cache off, and the smaller browser that it uses by default
// does not have it.
test.use({
  channel: "chromium",
  launchOptions: { ignoreDefaultArgs: ["--disable-back-forward-cache"] },
});

type Seen = { fromCache: boolean; text: string };

/** Notes what a page shows at the moment when the browser brings it back. */
const watch = (page: Page) =>
  page.evaluate(() =>
    window.addEventListener("pageshow", (e) => {
      Reflect.set(window, "seen", { fromCache: e.persisted, text: document.body.innerText });
    }),
  );

async function goBack(page: Page, path: string): Promise<Seen> {
  // Not page.goBack(), which waits for a load that does not happen.
  await page.evaluate(() => setTimeout(() => history.back()));
  await page.waitForFunction(() => Reflect.has(window, "seen"));
  const seen = await page.evaluate(() => Reflect.get(window, "seen") as Seen);
  expect(seen.fromCache, `${path} came from the cache`).toBe(true);
  return seen;
}

async function signOutAtHome(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Home" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin/);
}

test("the key and the recovery codes do not come back after signing out", async ({ page }) => {
  const email = "back-codes@example.com";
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

const PAGES = ["/home", "/health", "/vault", "/packet", "/checkin", "/me/sessions", "/me/security"];

test("no page behind sign-in shows anything after the session ended", async ({ page }) => {
  const email = "back-all@example.com";
  await signUp(page, email, "Zebra");
  const cookies = await page.context().cookies();
  for (const path of PAGES) {
    await page.context().addCookies(cookies);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await watch(page);
    await page.goto("/signin?away");
    // As if it was signed out from another device.
    await page.context().clearCookies();
    const { text } = await goBack(page, path);
    expect(text.trim(), path).toBe("Loading…");
    await expect(page).toHaveURL(/\/signin/);
  }
});

test("someone who is still signed in finds the page again", async ({ page }) => {
  await signUp(page, "back-in@example.com");
  await page.goto("/health");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await watch(page);
  await page.goto("/signin");
  await goBack(page, "/health");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await expect(page).toHaveURL(/\/health/);
});

test("going back without a connection offers to try again", async ({ page }) => {
  await signUp(page, "back-offline@example.com");
  await page.goto("/health");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await watch(page);
  await page.goto("/signin");
  await page.context().setOffline(true);
  await goBack(page, "/health");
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
