// Signing up and in when something is not right: what was typed, the code, or the answer.

import { expect, type Page } from "@playwright/test";

import { askForCode, control, enterCode, signIn, signUp, test } from "./people";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const alert = (page: Page) => page.getByRole("main").getByRole("alert");
const SLOW = { timeout: 15_000 };

const wrong = (code: string) => (code.replace(/\D/g, "") === "22222222" ? "33333333" : "22222222");

test.describe("signing up", () => {
  test("checks what was typed before a code is sent", async ({ page }) => {
    let sent = 0;
    page.on("request", (req) => (sent += req.url().includes("/api/auth/signup/start") ? 1 : 0));
    const email = "checked-first@example.com";
    await page.goto("/signup");
    await page.getByLabel("Email").fill(email);
    const first = page.getByLabel("First name");
    const birth = page.getByLabel("Date of birth");

    for (const blank of ["   ", "\u200b\u3164"]) {
      await first.fill(blank);
      await button(page, "Send code").click();
      await expect(alert(page)).toHaveText("Write your first name.");
      await expect(first).toBeFocused();
    }
    await first.fill("A".repeat(101));
    await button(page, "Send code").click();
    await expect(alert(page)).toContainText('"First name" is too long. It can have up to 100');
    await first.fill("Ada");
    await page.getByLabel("Last name").fill("L".repeat(101));
    await button(page, "Send code").click();
    await expect(alert(page)).toContainText('"Last name" is too long');
    await expect(page.getByLabel("Last name")).toBeFocused();
    await page.getByLabel("Last name").fill(" ");

    const nextYear = `${new Date().getFullYear() + 1}-01-01`;
    for (const date of ["1899-12-31", nextYear, "2085-01-01"]) {
      await birth.fill(date);
      await button(page, "Send code").click();
      await expect(alert(page)).toContainText("Check your date of birth.");
      await expect(birth).toBeFocused();
      await expect(birth).toHaveAttribute("aria-invalid", "true");
    }
    // As typed with one digit too many. Playwright's fill() refuses such a year.
    await birth.click();
    await page.keyboard.type("01011985");
    await page.keyboard.type("5");
    await button(page, "Send code").click();
    await expect(birth).toBeFocused();
    expect(sent).toBe(0);

    await birth.fill("1985-05-01");
    await enterCode(page, await askForCode(page, email), "Verify and create account");
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  });

  test("can go back with everything still there, and get a new code", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Example");
    await page.getByLabel("Date of birth").fill("1985-05-01");
    await askForCode(page, "tyop@example.com");
    await expect(page.getByLabel("Code sent to tyop@example.com")).toBeFocused();

    await button(page, "Change your details").click();
    await expect(page.getByLabel("First name")).toBeFocused();
    await expect(page.getByLabel("First name")).toHaveValue("Ada");
    await expect(page.getByLabel("Last name")).toHaveValue("Example");
    await expect(page.getByLabel("Date of birth")).toHaveValue("1985-05-01");
    await expect(page.getByLabel("Email")).toHaveValue("tyop@example.com");

    const old = await askForCode(page, "typo@example.com");
    await button(page, "Send a new code").click();
    await expect(page.getByRole("status")).toHaveText("We sent a new code to typo@example.com.");
    await expect(page.getByLabel("Code sent to typo@example.com")).toBeFocused();
    const code = await control("code", "typo@example.com");
    expect(code).not.toBe(old);
    await enterCode(page, code, "Verify and create account");
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  });

  test("blames the code only when it is the code", async ({ page }) => {
    const email = "blame-up@example.com";
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Ada");
    const code = await askForCode(page, email);
    await enterCode(page, wrong(code), "Verify and create account");
    await expect(alert(page)).toHaveText("That code didn't work. Try again, or ask for a new one.");
    await notTheCode(page, "**/api/web/auth/signup/verify", async () => {
      await enterCode(page, code, "Verify and create account");
    });
    await enterCode(page, code, "Verify and create account");
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  });

  test("without a connection, does not blame the email", async ({ page }) => {
    const email = "no-connection@example.com";
    for (const path of ["/signup", "/signin"]) {
      await page.goto(path);
      if (path === "/signup") await page.getByLabel("First name").fill("Ada");
      await page.getByLabel("Email").fill(email);
      const start = `**/api/auth${path}/start`;
      await page.route(start, (route) => route.abort());
      await button(page, "Send code").click();
      await expect(alert(page)).toContainText("Try again.", SLOW);
      await expect(alert(page)).not.toContainText(/email/i);
      await page.unroute(start);
      await askForCode(page, email);
      await page.route(start, (route) => route.abort());
      await button(page, "Send a new code").click();
      await expect(alert(page)).toContainText("We don't know if the email was sent.", SLOW);
      await page.unroute(start);
    }
    // Only when it is the email.
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Email").fill("ada@example");
    await button(page, "Send code").click();
    await expect(alert(page)).toHaveText("Check the email address and try again.");
  });

  test("says that there is an account already, and leads to sign-in", async ({ page }) => {
    const email = "has-account@example.com";
    await signUp(page, email);
    await page.goto("/signup?next=/health");
    await page.getByLabel("First name").fill("Ada");
    await enterCode(page, await askForCode(page, email), "Verify and create account");
    await expect(alert(page)).toContainText(`There is already an account for ${email}.`);
    await expect(alert(page)).not.toContainText("code didn't work");
    await page.getByRole("link", { name: "Sign in instead" }).click();
    await expect(page).toHaveURL(/\/signin\?next=%2Fhealth$/);
  });

  test("the way to sign-in keeps the page they wanted", async ({ page }) => {
    await page.goto("/signin?next=/health");
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/signup\?next=%2Fhealth$/);
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/signin\?next=%2Fhealth$/);
  });

  test("goes on when the answer to a right code was lost", async ({ page }) => {
    const email = "lost-up@example.com";
    await page.goto("/signup");
    await page.getByLabel("First name").fill("Ada");
    const code = await askForCode(page, email);
    await loseAnswer(page, "**/api/web/auth/signup/verify");
    await enterCode(page, code, "Verify and create account");
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible(SLOW);
  });
});

/** What a page says to no connection, too many tries and a server that broke. */
async function notTheCode(page: Page, path: string, send: () => Promise<void>): Promise<void> {
  const answers = [
    [null, "We don't know if that code went through."],
    [{ status: 502, body: "<h1>502</h1>" }, "We don't know if that code went through."],
    [
      { status: 429, headers: { "Retry-After": "42" }, body: "{}" },
      "That's too many tries in a short time. Try again in 42 seconds.",
    ],
  ] as const;
  for (const [answer, text] of answers) {
    await page.route(path, (route) => (answer ? route.fulfill(answer) : route.abort()));
    await send();
    await expect(alert(page)).toContainText(text, SLOW);
    await expect(alert(page)).not.toContainText("didn't work");
    await expect(page.getByRole("textbox")).toBeFocused();
    await page.unroute(path);
  }
}

/** The request arrives and works, but the page does not hear it. */
const loseAnswer = (page: Page, path: string) =>
  page.route(path, async (route) => {
    await route.fetch();
    await route.abort();
  });

test.describe("signing in", () => {
  test("blames the code only when it is the code, and can send a new one", async ({ page }) => {
    const email = "blame-in@example.com";
    await signUp(page, email);
    await page.context().clearCookies();
    await page.goto("/signin");
    const old = await askForCode(page, email);
    await enterCode(page, wrong(old));
    await expect(alert(page)).toHaveText("That code didn't work. Try again, or ask for a new one.");
    await notTheCode(page, "**/api/web/auth/signin/verify", () => enterCode(page, old));
    await button(page, "Send a new code").click();
    await expect(page.getByRole("status")).toHaveText(`We sent a new code to ${email}.`);
    await enterCode(page, await control("code", email));
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  });

  test("goes on when the answer to a right code was lost", async ({ page }) => {
    const email = "lost-in@example.com";
    await signUp(page, email);
    await page.context().clearCookies();
    await loseAnswer(page, "**/api/web/auth/signin/verify");
    await signIn(page, email);
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible(SLOW);
  });

  test("does not go on as someone else who is signed in here", async ({ page }) => {
    await signUp(page, "lost-other@example.com");
    await signUp(page, "lost-here@example.com", "Bob");
    await page.route("**/api/web/auth/signin/verify", (route) => route.abort());
    await signIn(page, "lost-other@example.com");
    await expect(alert(page)).toContainText("We don't know if that code went through.", SLOW);
    await expect(page).toHaveURL(/\/signin/);
  });

  test("says when to try again after too many tries for a code", async ({ page }) => {
    await page.goto("/signin");
    await page.route("**/api/auth/signin/start", (route) =>
      route.fulfill({ status: 429, headers: { "Retry-After": "42" }, body: "{}" }),
    );
    await page.getByLabel("Email").fill("many@example.com");
    await button(page, "Send code").click();
    await expect(alert(page)).toContainText("Try again in 42 seconds.");
  });
});
