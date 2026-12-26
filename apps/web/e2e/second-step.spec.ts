// The second sign-in step, and confirming who you are, as people see them.

import { readFile } from "node:fs/promises";

import { expect, type Page } from "@playwright/test";

import { askForCode, control, enterCode, signIn, signUp, test } from "./people";

const EMAIL = "grace@example.com";
const APP_CODE = "Code from your authenticator app";

let secret = "";
let recoveryCodes: string[] = [];

const appCode = (steps = 0) => control("app-code", EMAIL, { secret, steps: String(steps) });
const wrongCode = async () => ((await appCode()) === "000000" ? "111111" : "000000");

const stored = (page: Page) =>
  page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);

/** At both sizes: nothing may be wider than the screen. */
async function look(page: Page, name: string, path: (file: string) => string): Promise<void> {
  for (const [size, width] of [
    ["phone", 375],
    ["desktop", 1280],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    const content = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(content, `${name} at ${width} px`).toBeLessThanOrEqual(width);
    await page.screenshot({ path: path(`${name}-${size}.png`), fullPage: true });
  }
}

async function answerFreshCheck(page: Page, code: string): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await dialog.getByRole("textbox").fill(code);
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toHaveCount(0);
}

/** On the sign-in page, once it asks for the second step. */
async function enterSecondStep(page: Page, code: string): Promise<void> {
  await expect(page.getByLabel(APP_CODE)).toHaveValue("");
  await enterCode(page, code);
}

test.describe.configure({ mode: "serial" });

test("turns the second step on, after confirming by email", async ({ page }, info) => {
  await signUp(page, EMAIL, "Grace");
  await page.getByRole("link", { name: "Second sign-in step" }).click();
  await expect(page.getByText("The second step is off.")).toBeVisible();
  await expect(page.getByText("If you lose both the app and the codes")).toBeVisible();
  await look(page, "off", info.outputPath.bind(info));

  await control("not-fresh", EMAIL);
  await page.getByRole("button", { name: "Set up the second step" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog.getByText(`We'll email a code to ${EMAIL}.`)).toBeVisible();
  await look(page, "fresh-email", info.outputPath.bind(info));

  // Escape cancels, and nothing has happened.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("The second step is off.")).toBeVisible();

  await page.getByRole("button", { name: "Set up the second step" }).click();
  await dialog.getByRole("button", { name: "Email me a code" }).click();
  await expect(dialog.getByLabel(`Code sent to ${EMAIL}`)).toBeVisible();
  await look(page, "fresh-email-code", info.outputPath.bind(info));
  await answerFreshCheck(page, await control("code", EMAIL));

  await expect(page.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  secret = ((await page.getByTestId("setup-key").textContent()) ?? "").replaceAll(" ", "");
  expect(secret).toMatch(/^[A-Z2-7]{32}$/);
  await look(page, "setup", info.outputPath.bind(info));

  await page.getByLabel("Six-digit code").fill(await wrongCode());
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("That code didn't work.");
  await look(page, "setup-wrong", info.outputPath.bind(info));
  await page.getByLabel("Six-digit code").fill(await appCode());
  await page.getByRole("button", { name: "Turn on" }).click();

  await expect(page.getByText("The second step is on.")).toBeVisible();
  recoveryCodes = await page.getByRole("listitem").allTextContents();
  expect(recoveryCodes).toHaveLength(10);
  await look(page, "codes", info.outputPath.bind(info));

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the codes" }).click();
  const file = await readFile(await (await downloading).path(), "utf8");
  for (const code of recoveryCodes) expect(file).toContain(code);

  const done = page.getByRole("button", { name: "Done" });
  await expect(done).toBeDisabled();
  await page.getByLabel("I saved these").check();
  await done.click();
  await expect(page.getByText("Recovery codes left: 10 of 10")).toBeVisible();
  await look(page, "on", info.outputPath.bind(info));
  expect(await stored(page)).toEqual([]);

  // Not shown again, and not kept for the Back button.
  await page.reload();
  await expect(page.getByText("Recovery codes left: 10 of 10")).toBeVisible();
  const html = await page.content();
  for (const hidden of [secret, ...recoveryCodes]) expect(html).not.toContain(hidden);
});

test("asks for the app's code after the emailed one", async ({ page, context }, info) => {
  await signIn(page, EMAIL, "/signin?next=/health");
  await expect(page.getByLabel(APP_CODE)).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  await look(page, "signin", info.outputPath.bind(info));

  await enterSecondStep(page, await wrongCode());
  await expect(page.getByText("That code didn't work.")).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  await enterSecondStep(page, await appCode());
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  expect(await stored(page)).toEqual([]);
});

test("starts again after five wrong codes", async ({ page }, info) => {
  await signIn(page, EMAIL);
  for (let i = 0; i < 5; i++) {
    await enterSecondStep(page, await wrongCode());
  }
  await expect(page.getByText("This sign-in has ended.")).toBeVisible();
  await look(page, "signin-ended", info.outputPath.bind(info));
  await enterCode(page, await askForCode(page, EMAIL));
  await enterSecondStep(page, recoveryCodes[0]?.toLowerCase() ?? "");
  await expect(page.getByRole("heading", { name: "Hello, Grace" })).toBeVisible();
});

test("asks for two codes in a row after many wrong ones", async ({ page }, info) => {
  await control("app-guessed", EMAIL);
  await signIn(page, EMAIL);
  await enterSecondStep(page, await appCode());
  await expect(page.getByText("so we need two in a row")).toBeVisible();
  await look(page, "signin-two-codes", info.outputPath.bind(info));
  await enterSecondStep(page, `${await appCode(-1)} ${await appCode()}`);
  await expect(page.getByRole("heading", { name: "Hello, Grace" })).toBeVisible();
});

test("makes a doctor packet after a code from the app", async ({ page }, info) => {
  await signIn(page, EMAIL);
  await enterSecondStep(page, recoveryCodes[1] ?? "");
  await page.getByRole("link", { name: "Doctor packet" }).click();
  await control("not-fresh", EMAIL);
  await page.getByRole("button", { name: "Generate PDF" }).click();
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog.getByLabel(APP_CODE)).toBeFocused();
  await look(page, "fresh-app", info.outputPath.bind(info));
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Generate PDF" })).toBeEnabled();

  await page.getByRole("button", { name: "Generate PDF" }).click();
  const downloading = page.waitForEvent("download");
  await answerFreshCheck(page, recoveryCodes[2] ?? "");
  expect((await downloading).suggestedFilename()).toMatch(/^familia-packet-.*\.pdf$/);
});

test("replaces the recovery codes, and turns off", async ({ page }, info) => {
  await signIn(page, EMAIL);
  await enterSecondStep(page, recoveryCodes[3] ?? "");
  await expect(page.getByRole("heading", { name: "Hello, Grace" })).toBeVisible();
  await page.goto("/me/security");
  await expect(page.getByText("Recovery codes left: 6 of 10")).toBeVisible();
  await page.getByRole("button", { name: "Get new recovery codes" }).click();
  await expect(page.getByText("Your earlier codes no longer work.")).toBeVisible();
  const fresh = await page.getByRole("listitem").allTextContents();
  expect(fresh.filter((code) => recoveryCodes.includes(code))).toEqual([]);
  await page.getByLabel("I saved these").check();
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Turn off the second step" }).click();
  await look(page, "turn-off", info.outputPath.bind(info));
  await page.getByRole("button", { name: "Turn off", exact: true }).click();
  await expect(page.getByText("The second step is off. You can remove")).toBeVisible();
  await look(page, "turned-off", info.outputPath.bind(info));
});

test("says so when the page cannot load, and in dark mode the QR code stays readable", async ({
  page,
}, info) => {
  await signIn(page, EMAIL);
  await expect(page.getByRole("heading", { name: "Hello, Grace" })).toBeVisible();
  await page.route("**/api/auth/totp", (route) => route.abort());
  await page.goto("/me/security");
  await expect(page.getByText("We couldn't load this page.")).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/auth/totp");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await page.getByRole("button", { name: "Set up the second step" }).click();
  const qr = page.getByRole("img", { name: "QR code for your authenticator app" });
  await expect(qr).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await look(page, "setup-dark", info.outputPath.bind(info));
});
