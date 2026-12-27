// What a person sees when something fails: that it failed, never an empty record,
// and a way on.

import { createServer, type Server } from "node:http";

import { hasDrafts, t } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, PORTS } from "../playwright.config";

import { startWeb, stopWeb } from "./own-web";
import { fromPage, signUp, test } from "./people";
import { addRecords } from "./records";

import type { ChildProcess } from "node:child_process";

const failed = (page: Page) => page.getByRole("heading", { name: "Something went wrong" });
const tryAgain = (page: Page) => page.getByRole("button", { name: "Try again" });

test.describe("a page that the server can't make", () => {
  const SITE = `http://localhost:${PORTS.ownWeb}`;
  let api: Server;
  let web: ChildProcess;

  // With this header the setting is unreadable for one request, so the page throws
  // (in its own layout), or its proof is gone, so the root layout throws.
  const BREAK = `
    import { subscribe } from "node:diagnostics_channel";
    subscribe("http.server.request.start", ({ request }) => {
      process.env.FAMILY_ENABLED = request.headers["x-break"] === "page" ? "broken" : "0";
      if (request.headers["x-break"] === "layout") delete request.headers["x-familia-policy"];
    });`;

  test.beforeAll(async () => {
    api = createServer((_, res) => res.writeHead(401).end("{}"));
    web = await startWeb(api, 60, { after: BREAK });
  });
  test.afterAll(() => stopWeb(api, web));

  for (const where of ["page", "layout"]) {
    test(`"Try again" asks for it again, when its ${where} fails`, async ({ page }) => {
      await page.setExtraHTTPHeaders({ "x-break": where });
      const res = await page.goto(`${SITE}/accept`);
      expect(res?.status()).toBe(500);
      expect(res?.headers()["content-security-policy"]).toMatch(
        /^default-src 'self'; script-src 'self' 'nonce-/,
      );
      await expect(failed(page)).toBeVisible();
      // Without its layout, the page knows only from the drafts that it is for testers.
      const banner = where === "page" || hasDrafts() ? 1 : 0;
      await expect(page.getByText(t("en", "testers.banner"))).toHaveCount(banner);
      const home = page.getByRole("link", { name: "Go to the home page" });
      await expect(home).toHaveAttribute("href", "/home");

      // Still broken: it says so again.
      const again = page.waitForResponse(`${SITE}/accept`);
      await tryAgain(page).click();
      expect((await again).status()).toBe(500);
      await expect(failed(page)).toBeVisible();

      await page.setExtraHTTPHeaders({});
      await tryAgain(page).click();
      await expect(page.getByText("Sharing is not available yet.")).toBeVisible();
    });
  }
});

/** Everything a person could take for "I have none of these". */
const EMPTY = /none yet|\bno \w+ yet|no alerts|\(0\b|nothing/i;

const PAGES = [
  ["/home", "medications", "We couldn't load your data.", "Current medications (1)"],
  ["/health", "conditions", "We couldn't load your records.", "Asthma"],
  ["/vault", "vault/documents", "We couldn't load your documents.", "Letter"],
  ["/audit", "audit", "We couldn't load your activity.", "A medication was added."],
  ["/me/sessions", "auth/sessions", "We couldn't load your devices.", "This device"],
  ["/home", "users/me", "We couldn't load your account", "Current medications (1)"],
] as const;

test.describe("a page whose data can't be loaded", () => {
  for (const [path, route, message, content] of PAGES) {
    test(`${path} without /${route} says so, and can try again`, async ({ page }) => {
      await signUp(page, `fails-${route.replaceAll("/", "-")}${path.length}@example.com`);
      await addRecords(page);
      const url = new RegExp(`/api/.*${route}(\\?|$)`);
      await page.route(url, (r) => r.fulfill({ status: 500, body: "{}" }));
      await page.goto(path);
      await expect(page.getByText(message)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Loading…")).toHaveCount(0);
      expect(await page.locator("main").innerText()).not.toMatch(EMPTY);

      // Still failing: it says so again, and the keyboard stays where it was.
      await tryAgain(page).click();
      await expect(page.getByText(message)).toHaveCount(0);
      await expect(tryAgain(page)).toBeFocused({ timeout: 15_000 });

      await page.unroute(url);
      await tryAgain(page).click();
      await expect(page.getByText(content).first()).toBeVisible();
      await expect(page.getByText(message)).toHaveCount(0);
    });
  }

  test("what is on the page stays there when a change can't be saved", async ({ page }) => {
    await signUp(page, "change-fails@example.com");
    await addRecords(page);
    await page.goto("/health");
    await page.route(/\/api\/health\/medications/, (r) =>
      r.request().method() === "GET" ? r.continue() : r.fulfill({ status: 500, body: "{}" }),
    );
    await page.getByRole("button", { name: "Add" }).first().click();
    await page.getByLabel("Name").fill("Metformin");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "medication" })).toBeVisible();
    await expect(page.getByText("Levothyroxine")).toBeVisible();
    // And so does what was typed.
    await expect(page.getByLabel("Name")).toHaveValue("Metformin");
  });

  test("the activity that is shown stays there when no more can be loaded", async ({ page }) => {
    await signUp(page, "more-fails@example.com");
    await page.evaluate(
      async (headers) => {
        for (let i = 0; i < 52; i++) await fetch("/api/health/medications", { headers });
      },
      await fromPage(page),
    );
    await page.goto("/audit");
    const row = page.getByText("Your medications were viewed.").first();
    await expect(row).toBeVisible();
    await page.route(/\/api\/audit/, (r) => r.fulfill({ status: 500, body: "{}" }));
    await page.getByRole("button", { name: "Load more" }).click();
    await expect(page.getByText("We couldn't load your activity.")).toBeVisible({
      timeout: 15_000,
    });
    await expect(row).toBeVisible();
    await page.unroute(/\/api\/audit/);
    await tryAgain(page).click();
    await expect(page.getByText("Your account was created.")).toBeVisible();
  });
});

test.describe("with family features on", () => {
  for (const [path, route, message, content] of [
    ["/family", "family/relationships", "We couldn't load your family.", "No one here yet"],
    ["/inbox", "family/alerts/inbox", "We couldn't load your inbox.", "No alerts yet"],
  ] as const) {
    test(`${path} says that it couldn't load, and can try again`, async ({ page }) => {
      await signUp(page, `family-fails${path.length}@example.com`);
      const url = new RegExp(`/api/${route}`);
      await page.route(url, (r) => r.fulfill({ status: 500, body: "{}" }));
      await page.goto(path);
      await expect(page.getByText(message)).toBeVisible({ timeout: 15_000 });
      expect(await page.locator("main").innerText()).not.toMatch(EMPTY);
      await page.unroute(url);
      await tryAgain(page).click();
      await expect(page.getByText(content)).toBeVisible();
    });
  }
});

test("an old invite link leads on to the home page while family features are off", async ({
  page,
}) => {
  await page.goto(`${NO_FAMILY_WEB}/accept/x`);
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fhome$/);
});

test("there is a site icon", async ({ page }) => {
  const res = await page.request.get("/favicon.ico");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toMatch(/^image\//);
});
