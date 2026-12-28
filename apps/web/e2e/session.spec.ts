import { expect, type Page } from "@playwright/test";

import { OTHER_WEB, PORTS, WEB } from "../playwright.config";

import { tap } from "./check-in";
import { askForCode, control, enterCode, fromPage, signIn, signUpOnPages, test } from "./people";

const EMAIL = "ada@example.com";

const stored = (page: Page) =>
  page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);

/** What names the browser stays after signing out. The session does not. */
const cookieNames = async (page: Page) => (await page.context().cookies()).map((c) => c.name);

/** The addresses that the page goes to from now on, without repeats in a row. */
function watchAddresses(page: Page): string[] {
  const seen: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const { pathname } = new URL(frame.url());
    if (seen.at(-1) !== pathname) seen.push(pathname);
  });
  return seen;
}

test.describe.configure({ mode: "serial" });

test("stays signed in after the page is closed, with nothing in browser storage", async ({
  page,
  context,
}) => {
  const bodies: string[] = [];
  // Read on the way: the page leaves as soon as it has the answer.
  await page.route("**/api/web/auth/**", async (route) => {
    const response = await route.fetch();
    bodies.push(await response.text());
    await route.fulfill({ response });
  });
  await signUpOnPages(page, EMAIL);

  // The second one only names the browser, to notice a new one.
  const cookies = await context.cookies();
  expect(cookies.map((c) => c.name).sort()).toEqual(["__Host-device", "__Host-session"]);
  for (const cookie of cookies) {
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax", path: "/" });
  }
  expect(await page.evaluate(() => document.cookie)).toBe("");
  // What the pages get to know: that the code was right, whose sign-up it is, and who they are.
  const fields = bodies.map((body) => (body ? Object.keys(JSON.parse(body) as object).join() : ""));
  expect([...new Set(fields)]).toEqual(["", "email", "userId"]);
  expect(await stored(page)).toEqual([]);

  await page.close();
  const reopened = await context.newPage();
  await reopened.goto("/home");
  await expect(reopened.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  expect(await stored(reopened)).toEqual([]);
});

test("stays signed in after the whole browser is closed", async ({ page, context, browser }) => {
  await signIn(page, EMAIL);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  // What a browser keeps when it quits: cookies with a lifetime, and no others.
  const kept = (await context.cookies()).filter((cookie) => cookie.expires > 0);
  await context.close();

  const restarted = await browser.newContext();
  await restarted.addCookies(kept);
  const reopened = await restarted.newPage();
  await reopened.goto("/home");
  await expect(reopened.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await restarted.close();
});

test("tells other sites nothing about the page someone came from", async ({ page }) => {
  const res = await page.goto("/signin?next=/records/medications");
  // "no-referrer" would hide our own address from ourselves too: with it, some
  // browsers send "Origin: null", which the API refuses.
  expect(res?.headers()["referrer-policy"]).toBe("same-origin");
  await page.evaluate((url) => {
    const link = Object.assign(document.createElement("a"), { href: url, textContent: "Away" });
    document.body.append(link);
  }, OTHER_WEB);
  const away = page.waitForRequest((req) => req.url() === `${OTHER_WEB}/`);
  await page.getByRole("link", { name: "Away" }).click();
  expect((await (await away).allHeaders()).referer).toBeUndefined();
});

test("removes tokens that an earlier version stored, and nothing else", async ({ page }) => {
  await page.goto("/signin");
  await page.evaluate(() => {
    for (const storage of [localStorage, sessionStorage]) {
      storage.setItem("familia.accessToken", "old");
      storage.setItem("familia.refreshToken", "old");
      storage.setItem("familia.userId", "old");
      storage.setItem("other", "kept");
    }
  });
  await page.goto("/");
  await expect.poll(() => stored(page)).toEqual(["other", "other"]);
});

test("the browser talks only to this site, and never sees the API's address", async ({ page }) => {
  const hosts = new Set<string>();
  const scripts: Promise<string>[] = [];
  page.on("request", (req) => hosts.add(new URL(req.url()).origin));
  page.on("response", (res) => {
    if (res.url().endsWith(".js")) scripts.push(res.text());
  });
  await signIn(page, EMAIL);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await page.goto("/records/medications");
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  expect([...hosts]).toEqual([WEB]);
  const code = (await Promise.all(scripts)).join("\n");
  expect(code.length).toBeGreaterThan(100_000);
  for (const secret of [`:${PORTS.api}`, "localhost:3000", "API_INTERNAL_URL", "PROXY_SECRET"]) {
    expect(code).not.toContain(secret);
  }
});

test("returns to sign-in once when the session is ended from another browser", async ({
  page,
  browser,
}) => {
  await signIn(page, EMAIL);
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();

  const other = await browser.newPage();
  await signIn(other, EMAIL);
  await expect(other.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await other.getByRole("link", { name: "Me", exact: true }).click();
  await other.getByRole("link", { name: /^Devices/ }).click();
  await expect(other.getByText("This device")).toHaveCount(1);
  // Every other session, so whichever one the first browser has.
  const others = other.getByRole("listitem").filter({ hasNotText: "This device" });
  for (let left = await others.count(); left > 0; left--) {
    await others.first().getByRole("button").click();
    await expect(others).toHaveCount(left - 1);
  }
  await expect(other.getByRole("status")).toHaveText(/ is signed out\.$/);

  const addresses = watchAddresses(page);
  await page.getByRole("link", { name: /^Medications/ }).click();
  await expect(page.getByText("You've been signed out.")).toBeVisible();
  // Time for a loop to show itself.
  await page.waitForTimeout(1_000);
  expect(addresses).toEqual(["/records/medications", "/signin"]);
  expect(await cookieNames(page)).toEqual(["__Host-device"]);

  // And afterwards to the page they wanted.
  await enterCode(page, await askForCode(page, EMAIL));
  await expect(page).toHaveURL(`${WEB}/records/medications`);
  await expect(page.getByRole("heading", { name: /^Medications/ })).toBeVisible();
  await other.close();
});

test("an open page returns to sign-in at the next action, without a reload", async ({
  page,
  browser,
}) => {
  await signIn(page, EMAIL, "/signin?next=/checkin");
  await expect(page.getByRole("button", { name: "Save check-in" })).toBeVisible();

  const other = await browser.newPage();
  await signIn(other, EMAIL);
  await expect(other.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  const statuses = await other.evaluate(
    async (headers) => {
      const sessions = (await (await fetch("/api/auth/sessions", { headers })).json()) as {
        id: string;
        current: boolean;
      }[];
      const others = sessions.filter((s) => !s.current);
      return Promise.all(
        others.map(
          async (s) =>
            (await fetch(`/api/auth/sessions/${s.id}`, { method: "DELETE", headers })).status,
        ),
      );
    },
    await fromPage(other),
  );
  expect(statuses.length).toBeGreaterThan(0);
  expect(new Set(statuses)).toEqual(new Set([204]));
  await other.close();

  const addresses = watchAddresses(page);
  await tap(page, "Pain", 0);
  await page.getByRole("button", { name: "Save check-in" }).click();
  await expect(page.getByText("You've been signed out.")).toBeVisible();
  await page.waitForTimeout(500);
  expect(addresses).toEqual(["/signin"]);
  await expect(page).toHaveURL(`${WEB}/signin?next=%2Fcheckin&reason=signed-out`);
});

test("a visitor who was not signed in is not told that they were", async ({ page }) => {
  await page.goto("/records/medications");
  await expect(page).toHaveURL(`${WEB}/signin?next=%2Frecords%2Fmedications`);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("You've been signed out.")).toHaveCount(0);
});

for (const next of [
  "//evil.example",
  "/\\evil.example",
  "/.//evil.example",
  "https://evil.example",
]) {
  test(`after signing in, next=${next} goes to /home`, async ({ page }) => {
    await page.goto(`/signin?next=${encodeURIComponent(next)}`);
    await enterCode(page, await askForCode(page, EMAIL));
    await expect(page).toHaveURL(`${WEB}/home`);
    await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  });
}

test("signing out ends the session, and Back does not show the page", async ({ page }) => {
  await signIn(page, EMAIL);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${WEB}/signin`);
  await expect(page.getByText("You've been signed out.")).toHaveCount(0);
  expect(await cookieNames(page)).toEqual(["__Host-device"]);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("Hello, Ada")).toHaveCount(0);
});

test("says so when signing out fails", async ({ page }) => {
  await signIn(page, EMAIL);
  await page.route("**/api/web/auth/session", (route) => route.abort());
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You're still signed in.")).toBeVisible();
  // The page stays, so that they can try again.
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
  await expect(page).toHaveURL(`${WEB}/home`);
  await page.unroute("**/api/web/auth/session");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${WEB}/signin`);
});

test("accepts both forms of the code", async ({ page }, info) => {
  await page.goto("/signin");
  const short = await askForCode(page, EMAIL);
  expect(short).toMatch(/^\d{4}-\d{4}$/);
  await page.getByRole("textbox").fill(short);
  await page.screenshot({ path: info.outputPath("code-short.png") });
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();

  await control("guessed", EMAIL);
  await page.goto("/signin");
  const long = await askForCode(page, EMAIL);
  expect(long).toMatch(/^\w{4}-\w{4}-\w{4}$/);
  await page.getByRole("textbox").fill(long.toLowerCase());
  await page.screenshot({ path: info.outputPath("code-long.png") });
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
});
