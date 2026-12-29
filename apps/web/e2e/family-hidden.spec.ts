// The website with FAMILY_ENABLED off. family.spec.ts has it on, which is the default.

import { en, LEGAL } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { NO_FAMILY_WEB, PORTS } from "../playwright.config";

import { PAGES, SIGNED_IN_FAMILY } from "./pages";
import { control, finishLater, settled, signIn, signUp, signUpOnPages, test } from "./people";
import { addRecords } from "./records";

/** Words that only family features need. */
const FAMILY_WORDS =
  /\b(famil(y|ies)|relatives?|invit\w*|inbox|alerts?|consents?|shar(e|es|ed|ing))\b/i;

/** A question about health on the packet page, which has nothing to do with families here. */
const HEALTH_QUESTION = en["packet.section.familyHistory"];

/**
 * What people agree to is one text for all sites, and its version stands for all of it. So
 * the two texts that name families and relatives say it here too, on their own pages.
 */
const LEGAL_TEXTS = [LEGAL.terms, LEGAL.health_data].flatMap(({ body }) => body);
const withoutLegal = (path: string, text: string) =>
  path.startsWith("/legal/")
    ? LEGAL_TEXTS.reduce((left, paragraph) => left.replaceAll(paragraph, ""), text)
    : text;

const ID = "6f0b1f0e-6d0c-4b52-9a39-0f6f3c6a2f11";
const FAMILY_API = [
  ["GET", "/api/families"],
  ["POST", "/api/families"],
  ["POST", "/api/families/preview"],
  ["POST", "/api/families/requests"],
  ["GET", `/api/families/${ID}/people`],
  ["GET", `/api/families/${ID}/tree`],
  ["PUT", `/api/families/people/${ID}/relationship`],
  ["GET", "/api/families/proposed"],
  ["POST", `/api/families/proposed/${ID}/agree`],
  ["DELETE", `/api/families/proposed/${ID}`],
  ["GET", "/api/family/notes"],
  ["DELETE", "/api/family/notes/x"],
  ["GET", "/api/family/relationships"],
  ["GET", "/api/family/grants"],
  ["GET", "/api/family/alerts"],
  ["GET", "/api/family/alerts/inbox"],
  ["GET", "/api/family/alerts/unread"],
  ["GET", "/api/blocks"],
  ["DELETE", `/api/blocks/${ID}`],
  ["GET", "/api/notices"],
  ["POST", `/api/notices/${ID}/seen`],
  ["GET", "/api/sharing"],
  ["PUT", "/api/sharing/family"],
  ["PUT", "/api/sharing/person"],
  ["POST", "/api/sharing/stop"],
  ["GET", "/api/sharing/sensitive"],
  ["POST", "/api/sharing/preview"],
  ["GET", "/api/sharing/views"],
  ["GET", "/api/sharing/with-me"],
  ["POST", "/api/sharing/read"],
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
  test.use({ baseURL: NO_FAMILY_WEB });

  test("no page says anything about family, sharing or an inbox", async ({ page }) => {
    test.setTimeout(180_000 /* every page, and there are many */);
    const check = async (path: string) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      const all = withoutLegal(path, await page.locator("body").innerText());
      const words = all.replaceAll(HEALTH_QUESTION, "");
      expect(words, path).not.toMatch(FAMILY_WORDS);
      const links = await page
        .locator("a")
        .evaluateAll((all) => all.map((a) => a.getAttribute("href")));
      expect(
        links.filter((href) => /family|inbox|accept/.test(href ?? "")),
        path,
      ).toEqual([]);
      // The source names no page or folder for families either. The setting is there
      // for signed-in pages, and one name in the source is the app's own.
      const html = (await (await page.request.get(path)).text())
        .replaceAll("&#x27;", "'")
        // Next.js cuts its data into scripts anywhere, also in the middle of a sentence.
        .replaceAll(/"\]\)<\/script><script[^>]*>self\.__next_f\.push\(\[1,"/g, "");
      const source = withoutLegal(path, html)
        .replaceAll('autoComplete="family-name"', "") // from HTML, for a last name
        .replaceAll(/\\"familyEnabled\\":false/g, "");
      expect(source.replaceAll("FAMILIA", ""), path).not.toMatch(/famil(y|ies)|\binbox\b/i);
    };
    // These are only about families, and have tests of their own below.
    const about = ["/accept", "/join", "/legal/family_name_age", "/setup/family"];
    const paths = [...PAGES, "/no-such-page"].filter(
      (path) => ![...about, ...SIGNED_IN_FAMILY].includes(path),
    );
    expect(paths).toEqual(expect.arrayContaining(["/me/sessions", "/signin", "/signup", "/audit"]));
    for (const path of ["/", "/signin", "/signup", "/no-such-page"]) await check(path);
    await signUp(page, "alone@example.com");
    await addRecords(page);
    for (const path of paths) await check(path);
  });

  test("nothing about signing in says anything about them either", () => {
    // Also what the pages show only at some step, or when something fails.
    const texts = Object.entries(en).filter(([key]) =>
      /^(auth|fresh|secondStep|undo|sessions?|signup|progress|details|agree|legal|notice|support|closed)\./.test(
        key,
      ),
    );
    expect(texts.length).toBeGreaterThan(100);
    expect(texts.filter(([, text]) => FAMILY_WORDS.test(text))).toEqual([]);
  });

  test("the pages of families lead home, signed in or not", async ({ page }) => {
    const pages = SIGNED_IN_FAMILY;
    expect(pages).toEqual(
      expect.arrayContaining(["/family", "/family/new", "/family/x", "/inbox"]),
    );
    for (const path of pages) {
      const res = await page.request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers().location).toBe("/home");
      expect(res.headers()["cache-control"]).toContain("no-store");
      await page.goto(path);
      await expect(page).toHaveURL(`${NO_FAMILY_WEB}/signin?next=%2Fhome`);
    }
    await signUp(page, "redirected@example.com");
    for (const path of pages) {
      await page.goto(path);
      await expect(page).toHaveURL(`${NO_FAMILY_WEB}/home`);
      await expect(page.getByRole("heading", { name: "Hello, Ada" })).toBeVisible();
    }
    // And from an old link through the sign-in page.
    await signIn(page, "redirected@example.com", "/signin?next=/family");
    await expect(page).toHaveURL(`${NO_FAMILY_WEB}/home`);
  });

  test("the family step leads on to the health questions, and keeps the way", async ({ page }) => {
    const next = (to: string) => (to ? `?next=${encodeURIComponent(to)}` : "");
    const ways = [
      ["", ""],
      ["/audit", "/audit"],
      ["/records?a=b", "/records?a=b"],
      // Not to what isn't there, not round in a circle, and not to another site.
      ["/join", ""],
      ["/setup/family", ""],
      ["//evil.example", ""],
    ] as const;
    for (const [wanted, then] of ways) {
      const path = `/setup/family${next(wanted)}`;
      const to = `/setup/health/1${next(then)}`;
      const headers = { "x-familia-query": "next=%2Finbox" };
      const res = await page.request.get(path, { maxRedirects: 0, headers });
      expect(res.status(), path).toBe(307);
      expect(res.headers().location, path).toBe(to);
      expect(res.headers()["cache-control"]).toContain("no-store");
    }
    await signUp(page, "past-the-family@example.com");
    await page.goto("/setup/family?next=%2Faudit");
    await finishLater(page);
    await expect(page).toHaveURL(`${NO_FAMILY_WEB}/audit`);
  });

  test("an old invite link says that sharing is not available, and asks nothing", async ({
    page,
  }) => {
    const asked: string[] = [];
    page.on("request", (req) => {
      if (req.url().includes("/api/")) asked.push(req.url());
    });
    await page.goto("/accept/x");
    await expect(page).toHaveURL(`${NO_FAMILY_WEB}/accept`);
    await expect(page.getByText("Sharing is not available yet.")).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test("a link to join a family says that there are none, and keeps nothing", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (req) => asked.push(`${req.url()} ${JSON.stringify(req.headers())}`));
    const token = "a".repeat(43);
    await page.goto(`/join#${token}`);
    await expect(page.getByText("Families are not available yet.")).toBeVisible();
    await expect(page.locator("main").getByRole("button")).toHaveCount(0);
    expect(asked.filter((one) => one.includes("/api/") || one.includes(token))).toEqual([]);
    expect(await page.evaluate(() => window.sessionStorage.length)).toBe(0);
  });

  test("signing up has three steps, and none about a family", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByText("Your account, step 1 of 3")).toBeVisible();
    await signUpOnPages(page, "three-steps@example.com");
    await page.goto("/me/privacy");
    await expect(page.getByRole("heading", { name: LEGAL.health_data.title })).toBeVisible();
    await expect(page.getByText(LEGAL.family_name_age.title)).toHaveCount(0);
    expect((await page.request.get("/legal/family_name_age")).status()).toBe(404);
  });

  test("whoever agreed to show their name and age before can read and withdraw it", async ({
    page,
  }) => {
    for (const [i, title] of [LEGAL.health_data.title, LEGAL.family_name_age.title].entries()) {
      const email = `in-a-family-before-${i}@example.com`;
      const { version } = LEGAL.family_name_age;
      await signUp(page, email);
      await page.goto("/me/privacy");
      const part = (name: string) => page.getByRole("region", { name });
      const withdraw = () =>
        part(title).getByRole("button", { name: "Withdraw this agreement" }).click();
      const ends = page.getByText(/leave all your families/);

      await control("in-a-family", email, { version }, PORTS.noFamilyControl);
      const memberships = async () =>
        JSON.parse(await control("memberships", email, {}, PORTS.noFamilyControl)) as string[];
      expect(await memberships()).toEqual(["member"]);
      await page.reload();
      const [text] = await Promise.all([
        page.waitForEvent("popup"),
        part(LEGAL.family_name_age.title).getByRole("link", { name: /^Read/ }).click(),
      ]);
      await expect(
        text.getByRole("heading", { name: LEGAL.family_name_age.title, level: 1 }),
      ).toBeVisible();
      await text.close();

      await settled(page);
      await withdraw();
      await expect(ends).toBeVisible();
      await settled(page);
      await page.getByRole("button", { name: "Yes, withdraw it" }).click();
      await expect(page.getByRole("button", { name: "Yes, withdraw it" })).toHaveCount(0);
      expect(await memberships()).toEqual(["ended"]);
      await page.context().clearCookies();
    }
  });

  test("the forwarder answers as for a route that does not exist", async ({ page }) => {
    await page.goto("/signin");
    const check = async () => {
      for (const [method, path] of FAMILY_API) {
        const unknown = await call(
          page,
          method,
          path.replace(/family|families|blocks|notices|sharing/, "nothing"),
        );
        expect(unknown[0]).toBe(404);
        expect(await call(page, method, path), `${method} ${path}`).toEqual(unknown);
      }
    };
    await check();
    await signUp(page, "forwarded@example.com");
    await check();
  });

  test("old entries about sharing stay in the activity log, without saying more", async ({
    page,
  }) => {
    await signUp(page, "once-shared@example.com");
    const someone = "6f0b1f0e-6d0c-4b52-9a39-0f6f3c6a2f11";
    await page.route(/\/api\/audit/, async (route) => {
      const res = await route.fetch();
      const log = (await res.json()) as { items: object[] };
      const old = ["invite.accepted", "consent.revoked", "alert.sent", "comanager.removed"];
      const entries = old.map((eventType, i) => ({
        ...log.items[0],
        eventId: `old-${i}`,
        eventType,
        subjectId: someone,
        actorUserId: someone,
        fromState: "active",
        toState: "revoked",
      }));
      await route.fulfill({ response: res, json: { ...log, items: [...entries, ...log.items] } });
    });
    await page.goto("/audit");
    await expect(page.getByText("A feature that is now turned off was used.")).toHaveCount(4);
    const words = await page.locator("main").innerText();
    expect(words).not.toMatch(FAMILY_WORDS);
    expect(await page.content()).not.toContain(someone.slice(0, 8));
  });

  test("the activity log has the two views for one person", async ({ page }) => {
    await signUp(page, "log@example.com");
    await page.goto("/audit");
    await expect(page.getByRole("button", { name: "Everything about my data" })).toBeVisible();
    await page.getByRole("button", { name: "What I did", exact: true }).click();
    await expect(page.getByText("their log")).toHaveCount(0);
  });
});
