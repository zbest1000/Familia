// Signing people up and in, as they would do it.

import { randomInt } from "node:crypto";

import { LEGAL } from "@familia/copy";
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

const details = (email: string, firstName: string) => ({
  email,
  firstName,
  dateOfBirth: "1985-05-01",
  country: "US",
  accept: { terms: LEGAL.terms.version, health_data: LEGAL.health_data.version },
});

/**
 * Makes an account and signs in, for tests that are not about signing up: with the requests
 * that the pages would send, from a page of the site. Other tabs do not hear of it.
 */
export async function signUp(page: Page, email: string, firstName = "Ada"): Promise<void> {
  await page.goto("/signin");
  const post = (path: string, body: object) =>
    page.evaluate(
      async ([url, json]) => {
        const headers = { "X-Requested-With": "familia", "Content-Type": "application/json" };
        const res = await fetch(url, { method: "POST", headers, body: json });
        if (!res.ok) throw new Error(`${url} answered ${res.status}`);
        return res.text();
      },
      [`/api/${path}`, JSON.stringify(body)] as const,
    );
  const { challengeId } = JSON.parse(await post("auth/signup/start", { email })) as {
    challengeId: string;
  };
  const code = (await codeFor(page, email)).replaceAll("-", "");
  await post("web/auth/signup/confirm", { challengeId, code });
  await post("web/auth/signup/complete", details(email, firstName));
  await page.goto("/home");
  // A name that is written from the right stands between two characters that nobody sees.
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(new RegExp(`^Hello, \u2068?${firstName}\u2069?$`));
}

/** Signs up as a person does, from the page that is open or from the first one. */
export async function signUpOnPages(page: Page, email: string, firstName = "Ada"): Promise<void> {
  await page.goto("/signup");
  await confirmEmail(page, email);
  await fillDetails(page, { firstName });
  await agree(page);
  await skipFamily(page);
  await finishLater(page);
  await expect(page.getByRole("heading", { name: `Hello, ${firstName}` })).toBeVisible();
}

/** On the sign-up page, up to the one that asks for the details. */
export async function confirmEmail(page: Page, email: string): Promise<void> {
  await enterCode(page, await askForCode(page, email), "Continue");
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
}

/** On the page that asks for them, up to the one with the two agreements. */
export async function fillDetails(
  page: Page,
  { firstName = "Ada", dateOfBirth = "1985-05-01", country = "United States" } = {},
): Promise<void> {
  await page.getByLabel("First name").fill(firstName);
  await page.getByLabel("Date of birth").fill(dateOfBirth);
  await page.getByLabel("Country").selectOption(country);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Your privacy" })).toBeVisible();
}

/** Until presses count in each part of a page that needs a deliberate one (lib/settled.tsx). */
export async function settled(page: Page): Promise<void> {
  // Its title can be there before, while the rest is still loading.
  const parts = page.locator("[data-settled]");
  await expect(parts.first()).toBeVisible();
  // The page notices what has moved with its next picture.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(page.locator('[data-settled]:not([data-settled="true"])')).toHaveCount(0);
}

/** The two boxes, and on. */
export async function agree(page: Page): Promise<void> {
  await settled(page);
  await page.getByLabel("I agree to the terms").check();
  await page.getByLabel(/^I agree that .* keeps my health data/).check();
  await page.getByRole("button", { name: "Continue" }).click();
}

/** On any screen of the health questions, out of them. */
export async function finishLater(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/setup\/health\/\d/, { timeout: 20_000 });
  await settled(page);
  await page.getByRole("button", { name: "Finish later" }).click();
}

/** The step about a family, on a site that has it. */
export async function skipFamily(page: Page): Promise<void> {
  if (page.url().startsWith(NO_FAMILY_WEB)) return;
  await page.getByRole("button", { name: "Not now" }).click();
}

/** On the sign-up or sign-in page, up to the screen that asks for the code. */
export async function askForCode(page: Page, email: string): Promise<string> {
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect(page.getByLabel(`Code sent to ${email}`)).toBeVisible();
  return codeFor(page, email);
}

const codeFor = (page: Page, email: string) =>
  control(
    "code",
    email,
    {},
    page.url().startsWith(NO_FAMILY_WEB) ? PORTS.noFamilyControl : PORTS.control,
  );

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

/**
 * Two people whom an invite connected before there were families, each with an account
 * already: in an open family, or with `proposed` in one that both have yet to agree to.
 */
export const connect = (
  email: string,
  other: string,
  more: {
    type?: string;
    back?: string;
    blood?: "yes" | "no";
    otherBlood?: "yes" | "no";
    proposed?: "1";
  } = {},
) => control("connect", email, { other, ...more });
