// Signing people up and in, as they would do it.

import { randomInt } from "node:crypto";

import { test as base, expect, type Page } from "@playwright/test";

import { FAMILY_WEB, PORTS } from "../playwright.config";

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
  port: number = PORTS.control,
): Promise<string> {
  const url = `http://localhost:${port}/${path}?email=${encodeURIComponent(email)}`;
  const res = await fetch(url);
  expect(res.ok).toBe(true);
  return res.text();
}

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
  const family = page.url().startsWith(FAMILY_WEB);
  return control("code", email, family ? PORTS.familyControl : PORTS.control);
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
