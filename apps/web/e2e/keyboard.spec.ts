// The second step with the keyboard only. After each step the focus is on what
// comes next, never back at the top of the page.

import { APP_NAME } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { APP_CODE, appCode, askForCode, control, signUp, test } from "./people";

const EMAIL = "keys@example.com";
const press = async (page: Page, name: string) => {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeEnabled();
  // Tab, as a person would, until it is reached.
  for (let i = 0; i < 30; i++) {
    if (await button.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
};

test("setting up, replacing codes, turning off and signing in", async ({ page }) => {
  await signUp(page, EMAIL);
  await page.goto("/me/security");
  await control("not-fresh", EMAIL);

  // The check that it is them: cancelled, then with a wrong code, then a right one.
  await press(page, "Set up the second step");
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Set up the second step" })).toBeFocused();
  await page.keyboard.press("Enter");
  await press(page, "Email me a code");
  const emailed = page.getByLabel(`Code sent to ${EMAIL}`);
  await expect(emailed).toBeFocused();
  await page.keyboard.type("2222-2222");
  await page.keyboard.press("Enter");
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  await expect(emailed).toBeFocused();
  await page.keyboard.type(await control("code", EMAIL));
  await page.keyboard.press("Enter");

  await expect(page.getByRole("heading", { name: `1. Add ${APP_NAME}` })).toBeFocused();
  const key = (await page.getByTestId("setup-key").textContent()) ?? "";
  const secret = key.replaceAll(" ", "");
  const [recoveryCode = ""] = await page.getByRole("listitem").allTextContents();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await press(page, "Copy the key");
  await expect(page.getByText("Key copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret);

  await press(page, "Cancel");
  await expect(page.locator(":focus")).toContainText("The second step is off.");
  await press(page, "Set up the second step");
  await expect(page.getByRole("heading", { name: `1. Add ${APP_NAME}` })).toBeFocused();
  const again = ((await page.getByTestId("setup-key").textContent()) ?? "").replaceAll(" ", "");
  expect(again).not.toBe(secret);
  while (!(await page.getByLabel("I saved these").evaluate((el) => el === document.activeElement)))
    await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  const code = page.getByLabel("Six-digit code");
  await expect(code).toBeFocused();
  await page.keyboard.type((await appCode(EMAIL, again)) === "000000" ? "111111" : "000000");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("That code didn't work.");
  await expect(code).toBeFocused();
  await page.keyboard.type(await appCode(EMAIL, again));
  await page.keyboard.press("Enter");
  await expect(page.locator(":focus")).toContainText("The recovery codes you saved work now.");

  await press(page, "Get new recovery codes");
  await expect(page.getByRole("heading", { name: "Your new recovery codes" })).toBeFocused();
  await press(page, "Keep the old codes");
  await expect(page.locator(":focus")).toContainText("Your old recovery codes still work.");

  await page.route("**/api/auth/totp", (route) => route.abort());
  await press(page, "Get new recovery codes");
  await press(page, "Keep the old codes");
  const unsure = page.locator(":focus");
  await expect(unsure).toContainText("We can't tell right now", { timeout: 15_000 });
  await page.unrouteAll();
  await press(page, "Check again");
  await expect(page.locator(":focus")).toContainText("Your old recovery codes still work.");

  await press(page, "Turn off the second step");
  await expect(page.locator(":focus")).toContainText("Signing in will take only a code");
  await press(page, "Keep it on");
  await expect(page.getByRole("button", { name: "Turn off the second step" })).toBeFocused();

  // Signing in.
  await page.context().clearCookies();
  await page.goto("/signin");
  const first = await askForCode(page, EMAIL);
  await expect(page.getByLabel(`Code sent to ${EMAIL}`)).toBeFocused();
  await page.keyboard.type(first);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(APP_CODE)).toBeFocused();
  await page.keyboard.type(recoveryCode); // from the setup that was cancelled
  await page.keyboard.press("Enter");
  await expect(page.getByText("Check it for typing mistakes.")).toBeVisible();
  await expect(page.getByLabel(APP_CODE)).toBeFocused();
  await press(page, "Use a different email");
  await expect(page.getByLabel("Email")).toBeFocused();
  await askForCode(page, EMAIL);
  await page.keyboard.type(await control("code", EMAIL));
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(APP_CODE)).toBeFocused();
  await page.keyboard.type(await appCode(EMAIL, again));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();

  await page.goto("/me/security");
  await press(page, "Turn off the second step");
  await press(page, "Turn off");
  await expect(page.locator(":focus")).toContainText("The second step is off. You can remove");
});
