// Signing people up and in, as they would do it.

import { randomInt } from "node:crypto";

import { test as base, expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, PORTS } from "../playwright.config";

/** Each test is another visitor, so that they do not share a rate limit. */
export const test = base.extend({
  // eslint-disable-next-line no-empty-pattern -- Playwright needs the braces
  extraHTTPHeaders: async ({}, provide) => {
    await provide({
      "X-Forwarded-For": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`,
    });
  },
});

export async function control(
  path: string,
  email: string,
  more: Record<string, string> = {},
  port: number = PORTS.control,
): Promise<string> {
  const query = new URLSearchParams({ email, ...more });
  const res = await fetch(`http://localhost:${port}/${path}?${query}`);
  expect(res.ok).toBe(true);
  return res.text();
}

/** What each request of the site's own pages has, for whoever is signed in there. */
export const fromPage = (page: Page): Promise<Record<string, string>> =>
  page.evaluate(async () => {
    const me = (await (await fetch("/api/users/me")).json()) as { id: string };
    return { "X-Requested-With": "familia", "X-Familia-Person": me.id };
  });

export async function signUp(page: Page, email: string, firstName = "Ada"): Promise<void> {
  await page.goto("/signup");
  await page.getByLabel("First name").fill(firstName);
  await enterCode(page, await askForCode(page, email), "Verify and create account");
  await expect(page.getByRole("heading", { name: `Hello, ${firstName}` })).toBeVisible();
}

/** On the sign-up or sign-in page, up to the screen that asks for the code. */
export async function askForCode(page: Page, email: string): Promise<string> {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(`Code sent to ${email}`)).toBeVisible();
  const noFamily = page.url().startsWith(NO_FAMILY_WEB);
  return control("code", email, {}, noFamily ? PORTS.noFamilyControl : PORTS.control);
}

export async function enterCode(
  page: Page,
  code: string,
  button = "Verify and sign in",
): Promise<void> {
  await page.getByRole("textbox").fill(code);
  await page.getByRole("button", { name: button }).click();
}

export async function signIn(page: Page, email: string, path = "/signin"): Promise<void> {
  await page.goto(path);
  await enterCode(page, await askForCode(page, email));
}

export const APP_CODE = "Code from your authenticator app";

/** On the sign-in page, once it asks for the second step. */
export async function enterSecondStep(page: Page, code: string): Promise<void> {
  await expect(page.getByLabel(APP_CODE)).toHaveValue("");
  await enterCode(page, code);
}

/** At both sizes: nothing may be wider than the screen. */
export async function look(
  page: Page,
  name: string,
  path: (file: string) => string,
): Promise<void> {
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

export const appCode = (email: string, secret: string) =>
  control("app-code", email, { secret, steps: "0" });

export type Setup = { secret: string; recoveryCodes: string[] };

/** Starts a setup, up to the last button: the codes are saved and the code is entered. */
export async function startSetup(page: Page, email: string): Promise<Setup> {
  await page.goto("/me/security");
  await page.getByRole("button", { name: "Set up the second step" }).click();
  const key = (await page.getByTestId("setup-key").textContent()) ?? "";
  const secret = key.replaceAll(" ", "");
  const recoveryCodes = await page.getByRole("listitem").allTextContents();
  expect(recoveryCodes).toHaveLength(10);
  await page.getByLabel("I saved these").check();
  await page.getByLabel("Six-digit code").fill(await appCode(email, secret));
  return { secret, recoveryCodes };
}

export async function turnOn(page: Page, email: string): Promise<Setup> {
  const made = await startSetup(page, email);
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("The second step is on, and your other devices")).toBeVisible();
  return made;
}

/** The link in the newest email that the second step is on. */
export async function undoLink(email: string): Promise<string> {
  const link = async () => {
    const sent = JSON.parse(await control("emails", email)) as { text: string }[];
    return sent
      .flatMap(({ text }) => text.split("\n"))
      .filter((line) => line.includes("/undo-second-step#"))
      .at(-1);
  };
  await expect.poll(link).toBeTruthy();
  return (await link()) ?? "";
}
