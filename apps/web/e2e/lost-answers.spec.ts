// The second step when an answer from the API gets lost: the change was made, but
// the page does not hear it. The page must find out, and never leave someone locked
// out or trusting codes that do not work.

import { expect, type Page } from "@playwright/test";

import { enterSecondStep, signIn, signUp, startSetup, test, turnOn, type Setup } from "./people";

/** The next request reaches the API, and its answer never arrives. */
async function loseAnswer(page: Page, path: string, method = "POST"): Promise<void> {
  let lost = false;
  await page.route(`**/api/auth/totp${path}`, async (route) => {
    if (lost || route.request().method() !== method) return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort();
  });
}

/** Neither the request nor anything after it gets through. */
const goOffline = (page: Page) => page.route("**/api/auth/totp**", (route) => route.abort());

const turnOnButton = (page: Page) => page.getByRole("button", { name: "Turn on" });
const NOW_ON = "The recovery codes you saved work now.";

async function signsInWith(page: Page, email: string, code = ""): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, email);
  await enterSecondStep(page, code);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
}

test("turning on: says that it is on, and the saved codes work", async ({ page }) => {
  const email = "lost-on@example.com";
  await signUp(page, email);
  const { recoveryCodes } = await startSetup(page, email);
  await loseAnswer(page, "/confirm");
  await turnOnButton(page).click();
  await expect(page.getByText(NOW_ON)).toBeVisible();
  await expect(page.getByText("Recovery codes left: 10 of 10")).toBeVisible();
  await signsInWith(page, email, recoveryCodes[0]);
});

test("turning on: says so if it cannot tell, and finds out later", async ({ page }) => {
  const email = "lost-both@example.com";
  await signUp(page, email);
  const { recoveryCodes } = await startSetup(page, email);
  await page.route("**/api/auth/totp/confirm", async (route) => {
    await route.fetch();
    await route.abort();
  });
  await page.route("**/api/auth/totp", (route) => route.abort());
  await turnOnButton(page).click();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("We got no answer", { timeout: 15_000 });
  // Still there to be saved.
  expect(await page.getByRole("listitem").allTextContents()).toEqual(recoveryCodes);

  await page.unrouteAll();
  await page.getByLabel("Six-digit code").fill("123456");
  await turnOnButton(page).click();
  await expect(page.getByText(NOW_ON)).toBeVisible();
});

test("turning on: says that it is still off if the request never arrived", async ({ page }) => {
  const email = "never-sent@example.com";
  await signUp(page, email);
  await startSetup(page, email);
  await page.route("**/api/auth/totp/confirm", (route) => route.abort(), { times: 1 });
  await turnOnButton(page).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("is still off");
});

test("two tabs: the one that lost never tells anyone to delete an app entry", async ({ page }) => {
  const email = "two-tabs@example.com";
  await signUp(page, email);
  const other = await page.context().newPage();
  await startSetup(page, email);
  await startSetup(other, email);

  await turnOnButton(page).click();
  const says = page.getByRole("status").first();
  await expect(says).toContainText("This setup has ended, and the second step is still off.");
  await expect(says).not.toContainText(/remove|delete/i);

  await startSetup(page, email); // ends the setup in the other tab
  await turnOnButton(page).click();
  await expect(page.getByText(NOW_ON)).toBeVisible();
  await turnOnButton(other).click();
  await expect(other.getByText("was turned on in another tab")).toBeVisible();
  await expect(other.getByRole("status").first()).not.toContainText(/remove|delete/i);
});

test("leaving before the last step leaves it off", async ({ page }) => {
  const email = "left@example.com";
  await signUp(page, email);
  await startSetup(page, email);
  await page.goto("/home");
  await page.goto("/me/security");
  await expect(page.getByText("The second step is off.")).toBeVisible();
  await page.context().clearCookies();
  await signIn(page, email);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
});

test.describe("replacing the codes", () => {
  async function newCodes(page: Page, email: string): Promise<Setup> {
    await signUp(page, email);
    const { secret, recoveryCodes } = await turnOn(page, email);
    await page.getByRole("button", { name: "Get new recovery codes" }).click();
    await expect(page.getByText("Your old codes still work")).toBeVisible();
    await page.getByLabel("I saved these").check();
    return { secret, recoveryCodes };
  }
  const use = (page: Page) => page.getByRole("button", { name: "Use these codes" });

  test("the old ones work if the new ones never arrived", async ({ page }) => {
    const email = "lost-codes@example.com";
    await signUp(page, email);
    const { recoveryCodes } = await turnOn(page, email);
    await loseAnswer(page, "/recovery-codes");
    await page.getByRole("button", { name: "Get new recovery codes" }).click();
    await expect(page.getByText("That didn't work.")).toBeVisible();
    await signsInWith(page, email, recoveryCodes[0]);
  });

  test("says that the new ones work after a lost answer", async ({ page }) => {
    const email = "lost-use@example.com";
    await newCodes(page, email);
    const [fresh] = await page.getByRole("listitem").allTextContents();
    await loseAnswer(page, "/recovery-codes/use");
    await use(page).click();
    await expect(page.getByText("Your new recovery codes work now.")).toBeVisible();
    await signsInWith(page, email, fresh);
  });

  test("can be tried again when there is no connection", async ({ page }) => {
    const email = "retry-use@example.com";
    await newCodes(page, email);
    await goOffline(page);
    await use(page).click();
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("We got no answer", { timeout: 15_000 });
    await page.unrouteAll();
    await page.route("**/recovery-codes/use", (route) => route.abort(), { times: 1 });
    await use(page).click();
    await expect(alert).toContainText("Your old codes still work, and the new ones don't yet.");
    await use(page).click();
    await expect(page.getByText("Your new recovery codes work now.")).toBeVisible();
  });
});

test("turning off: says that it is off", async ({ page }) => {
  const email = "lost-off@example.com";
  await signUp(page, email);
  await turnOn(page, email);
  // Each repeat of this request is lost too.
  await page.route("**/api/auth/totp", async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "Turn off the second step" }).click();
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByText("The second step is off. You can remove")).toBeVisible({
    timeout: 15_000,
  });
});
