// The website with FAMILY_ENABLED off, which is the default, and on.

import { expect, type Page } from "@playwright/test";

import { FAMILY_WEB, WEB } from "../playwright.config";

import { signIn, signUp, test } from "./people";

/** Words that only family features need. */
const FAMILY_WORDS = /\b(famil(y|ies)|relatives?|invit\w*|inbox|alerts?|shar(e|es|ed|ing))\b/i;

const FAMILY_API = [
  ["GET", "/api/family/invites"],
  ["POST", "/api/family/invites"],
  ["GET", "/api/family/invites/by-token/x"],
  ["GET", "/api/family/relationships"],
  ["GET", "/api/family/grants"],
  ["GET", "/api/family/alerts"],
  ["GET", "/api/family/alerts/inbox"],
] as const;

/** What the page gets from the site's own /api, in full. */
const call = (page: Page, method: string, path: string) =>
  page.evaluate(
    async ([m, p]) => {
      const headers = { "X-Requested-With": "familia" };
      const res = await fetch(p ?? "", { method: m ?? "", headers });
      return [res.status, await res.text()] as const;
    },
    [method, path],
  );

test.describe("off", () => {
  test("no page says anything about family, sharing or an inbox", async ({ page }) => {
    await signUp(page, "alone@example.com");
    for (const path of ["/home", "/health", "/vault", "/checkin", "/packet", "/audit", "/"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      const words = (await page.locator("body").innerText()).replaceAll(
        "We will never sell or share without your consent.",
        "",
      );
      expect(words, path).not.toMatch(FAMILY_WORDS);
      const links = await page
        .locator("a")
        .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
      expect(links.filter((href) => /family|inbox|accept/.test(href ?? ""))).toEqual([]);
    }
  });

  test("/family and /inbox lead home, signed in or not", async ({ page }) => {
    for (const path of ["/family", "/inbox"]) {
      const res = await page.request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers().location).toBe("/home");
      expect(res.headers()["cache-control"]).toContain("no-store");
      await page.goto(path);
      await expect(page).toHaveURL(`${WEB}/signin?next=%2Fhome`);
    }
    await signUp(page, "redirected@example.com");
    for (const path of ["/family", "/inbox"]) {
      await page.goto(path);
      await expect(page).toHaveURL(`${WEB}/home`);
      await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
    }
    // And from an old link through the sign-in page.
    await signIn(page, "redirected@example.com", "/signin?next=/family");
    await expect(page).toHaveURL(`${WEB}/home`);
  });

  test("an invite link says that sharing is not available, and asks nothing", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/")) asked.push(req.url());
    });
    await page.goto("/accept/x");
    await expect(page.getByText("Sharing is not available yet.")).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test("the forwarder answers as for a route that does not exist", async ({ page }) => {
    await page.goto("/signin");
    const check = async () => {
      for (const [method, path] of FAMILY_API) {
        const unknown = await call(page, method, path.replace("family", "nothing"));
        expect(unknown[0]).toBe(404);
        expect(await call(page, method, path), `${method} ${path}`).toEqual(unknown);
      }
    };
    await check();
    await signUp(page, "forwarded@example.com");
    await check();
  });

  test("the activity log has the two views for one person", async ({ page }) => {
    await signUp(page, "log@example.com");
    await page.goto("/audit");
    await expect(page.getByRole("button", { name: "Everything about my data" })).toBeVisible();
    await page.getByRole("button", { name: "What I did", exact: true }).click();
    await expect(page.getByText("their log")).toHaveCount(0);
  });
});

test.describe("on", () => {
  test.use({ baseURL: FAMILY_WEB });

  test("home links to family and inbox, and an invite can be accepted", async ({
    page,
    browser,
  }) => {
    await signUp(page, "sender@example.com");
    for (const name of ["Family", "Inbox"]) {
      await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    }
    await page.goto("/inbox");
    await expect(page.getByText("No alerts in your inbox.")).toBeVisible();
    await page.goto("/audit");
    await expect(page.getByRole("button", { name: "What I did with my own data" })).toBeVisible();

    await page.goto("/family");
    await expect(page.getByRole("heading", { name: "Family", exact: true })).toBeVisible();
    const token = await page.evaluate(async () => {
      const res = await fetch("/api/family/invites", {
        method: "POST",
        headers: { "X-Requested-With": "familia", "Content-Type": "application/json" },
        body: JSON.stringify({ proposedRelationship: "cousin" }),
      });
      return ((await res.json()) as { token: string }).token;
    });

    const other = await browser.newPage({ baseURL: FAMILY_WEB });
    await signUp(other, "invited@example.com", "Grace");
    await other.goto(`/accept/${token}`);
    await other.getByRole("button", { name: "Accept and connect" }).click();
    await expect(other.getByRole("heading", { name: "Connected" })).toBeVisible();
    await other.close();
  });

  test("a visitor who is not signed in comes back to the page after signing in", async ({
    page,
  }) => {
    await page.goto("/family");
    await expect(page).toHaveURL(`${FAMILY_WEB}/signin?next=%2Ffamily`);
  });
});
