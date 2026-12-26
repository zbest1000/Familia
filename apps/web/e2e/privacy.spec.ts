// Nothing but this site: no trackers, no other origins, and a policy that makes
// the browser refuse them. Runs against the production build.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";

import { expect, type BrowserContext, type Page } from "@playwright/test";

import { FAMILY_WEB, PORTS, WEB } from "../playwright.config";

import { PAGES } from "./pages";
import { signUp, test } from "./people";

const ELSEWHERE = `http://localhost:${PORTS.elsewhere}`;
const ROOT = join(__dirname, "../../..");

type Refusal = { directive: string; blocked: string };

/** Everything that this context asks for, and all that the policy refuses in it. */
async function watch(context: BrowserContext): Promise<{ urls: string[]; refused: Refusal[] }> {
  const urls: string[] = [];
  const refused: Refusal[] = [];
  context.on("request", (req) => urls.push(req.url()));
  context.on("weberror", (err) => refused.push({ directive: "error", blocked: String(err) }));
  await context.exposeFunction("reportRefusal", (r: Refusal) => void refused.push(r));
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      const report = (window as unknown as { reportRefusal: (r: object) => void }).reportRefusal;
      report({ directive: e.effectiveDirective, blocked: e.blockedURI || e.sourceFile });
    });
  });
  return { urls, refused };
}

const strangers = (urls: string[], site: string) =>
  urls.filter(
    (url) => new URL(url).origin !== site && !/^(blob:http:\/\/localhost|data:)/.test(url),
  );

/** Addresses in the page itself, such as preconnect, that need not be a request. */
const namedOrigins = async (page: Page) =>
  [...(await page.content()).matchAll(/(?:href|src|srcset|content|action)="(https?:)?\/\/[^"]+/g)]
    .map(([match]) => match)
    .filter((match) => !match.includes(new URL(page.url()).host));

for (const [name, site] of [
  ["family features off", WEB],
  ["family features on", FAMILY_WEB],
] as const) {
  test.describe(`with ${name}`, () => {
    test.use({ baseURL: site });

    test("no page asks another site for anything, signed out or in", async ({ page, context }) => {
      test.setTimeout(60_000);
      expect(PAGES).toEqual(expect.arrayContaining(["/", "/home", "/signin", "/accept/x"]));
      const { urls, refused } = await watch(context);
      const visitAll = async () => {
        for (const path of [...PAGES, "/no-such-page"]) {
          await page.goto(path);
          await page.waitForLoadState("networkidle");
          // It ran its scripts: a page that they are missing from shows "Loading…".
          await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
          await expect(page.getByText("Loading…"), path).toHaveCount(0);
          expect(await namedOrigins(page), path).toEqual([]);
        }
      };
      await visitAll();
      await signUp(page, "visitor@example.com");
      await visitAll();
      expect(urls.length).toBeGreaterThan(100);
      expect(strangers(urls, site)).toEqual([]);
      expect(refused).toEqual([]);
    });
  });
}

test("no page is wider than a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signUp(page, "phone-sized@example.com");
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(375);
  }
});

test.describe("the policy", () => {
  let elsewhere: Server;
  const reached: string[] = [];

  test.beforeAll(async () => {
    elsewhere = createServer((req, res) => {
      reached.push(req.url ?? "");
      res.setHeader("Access-Control-Allow-Origin", "*");
      if (req.url === "/scan.pdf") {
        res.setHeader("Content-Disposition", 'attachment; filename="scan.pdf"');
      }
      res.end("tracked = true");
    });
    await new Promise<void>((resolve) => elsewhere.listen(PORTS.elsewhere, "localhost", resolve));
  });

  test.afterAll(async () => {
    elsewhere.closeAllConnections();
    await new Promise((resolve) => elsewhere.close(resolve));
  });

  const policyOf = async (page: Page, path: string, headers = {}) => {
    const res = await page.request.get(path, { headers, failOnStatusCode: false });
    return { policy: res.headers()["content-security-policy"] ?? "", html: await res.text() };
  };

  test("is the same strict one on every page, with a new nonce each time", async ({ page }) => {
    const nonces = new Set<string>();
    const paths = [...PAGES, "/no-such-page", "/"];
    for (const path of paths) {
      const { policy, html } = await policyOf(page, path);
      const nonce = /'nonce-([\w+/=-]{22,})'/.exec(policy)?.[1] ?? "";
      expect(policy, path).toBe(
        [
          "default-src 'self'",
          `script-src 'self' 'nonce-${nonce}'`,
          "style-src 'self'",
          "img-src 'self' blob: data:",
          "connect-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'",
          "frame-ancestors 'none'",
        ].join("; "),
      );
      const scripts = html.match(/<script\b[^>]*>/g) ?? [];
      expect(scripts.length, path).toBeGreaterThan(0);
      for (const script of scripts) expect(script).toContain(`nonce="${nonce}"`);
      nonces.add(nonce);
    }
    expect(nonces.size).toBe(paths.length);
  });

  test("comes from the server, whatever the visitor sends", async ({ page }) => {
    const { policy, html } = await policyOf(page, "/signin", {
      "Content-Security-Policy": "script-src 'nonce-mine'",
      "Content-Security-Policy-Report-Only": "script-src 'nonce-mine'",
    });
    expect(policy).not.toContain("mine");
    expect(html).not.toContain("nonce-mine");
    expect(html).not.toContain('nonce="mine"');
  });

  test("covers a page that is reached with a POST, and keeps the other headers", async ({
    page,
  }) => {
    const res = await page.request.post("/signin", { form: { a: "b" }, failOnStatusCode: false });
    expect(res.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(res.headers()).toMatchObject({
      "referrer-policy": "same-origin",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
    });
  });

  test("is on every other kind of answer too", async ({ page }) => {
    const { html } = await policyOf(page, "/signin");
    const [script = ""] = /\/_next\/static\/[^"]+\.js/.exec(html) ?? [];
    const [style = ""] = /\/_next\/static\/[^"]+\.css/.exec(html) ?? [];
    expect([script, style]).not.toContain("");
    const all: [number, string, string, Record<string, string>?][] = [
      [200, "GET", script],
      [200, "GET", style],
      [200, "GET", "/favicon.ico"],
      [206, "GET", script, { Range: "bytes=0-3" }],
      [416, "GET", script, { Range: "bytes=999999999-" }],
      [405, "POST", script],
      [404, "GET", "/_next/static/none.js"],
      [307, "GET", "/family"],
      [308, "GET", "/signin/"],
      [400, "GET", "/_next/image"],
      // The forwarder: from the API, and its own refusals.
      [401, "GET", "/api/users/me"],
      [403, "POST", "/api/web/auth/signin/verify"],
      [404, "GET", "/api/nothing"],
      [405, "PUT", "/api/users/me"],
    ];
    for (const [status, method, path, headers = {}] of all) {
      const what = `${method} ${path}`;
      const res = await page.request.fetch(path, { method, headers, maxRedirects: 0 });
      expect(res.status(), what).toBe(status);
      const policies = res.headersArray().filter(({ name }) => /^content-security/i.test(name));
      expect(policies, what).toHaveLength(1);
      expect(policies[0]?.value, what).toMatch(/^default-src 'self'; script-src 'self' 'nonce-/);
      // Next.js leaves the other headers out of its own redirects, which have no content.
      if (status < 300 || status > 399) {
        expect(res.headers()["x-content-type-options"], what).toBe("nosniff");
      }
    }
  });

  test("stops everything that could tell another site something", async ({ page, context }) => {
    const { refused } = await watch(context);
    await page.route("https://tracker.example/**", (route) => {
      reached.push(route.request().url());
      return route.fulfill({ body: "" });
    });
    await page.goto("/signin");
    reached.length = 0;

    await page.evaluate((other) => {
      const add = (tag: string, props: object) =>
        document.body.append(Object.assign(document.createElement(tag), props));
      document.body.insertAdjacentHTML("beforeend", '<img src="https://tracker.example/x">');
      add("img", { src: `${other}/img` });
      add("script", { src: `${other}/script` });
      add("script", { textContent: "window.inline = true" });
      add("link", { rel: "stylesheet", href: `${other}/style` });
      add("iframe", { src: `${other}/frame` });
      add("object", { data: `${other}/object` });
      add("video", { src: `${other}/video` });
      add("base", { href: `${other}/` });
      navigator.sendBeacon(`${other}/beacon`);
      fetch(`${other}/fetch`).catch(() => {});
      new WebSocket(`${other.replace("http", "ws")}/socket`);
      const form = Object.assign(document.createElement("form"), {
        action: `${other}/form`,
        method: "post",
      });
      document.body.append(form);
      form.submit();
      try {
        // As a string, a timer is a script too.
        setTimeout("window.evaluated = true", 0);
      } catch {
        // Refused at once.
      }
    }, ELSEWHERE);

    const directives = [
      "base-uri",
      "connect-src",
      "form-action",
      "frame-src",
      "img-src",
      "media-src",
      "object-src",
      "script-src",
      "script-src-elem",
      "style-src-elem",
    ];
    await expect
      .poll(() => [...new Set(refused.map((r) => r.directive))].sort())
      .toEqual(directives);
    expect(refused.map((r) => r.blocked)).toContain("https://tracker.example/x");
    await page.waitForTimeout(300);
    expect(reached).toEqual([]);
    expect(await page.evaluate(() => ["inline", "evaluated"].filter((k) => k in window))).toEqual(
      [],
    );
    expect(await page.evaluate(() => location.pathname)).toBe("/signin");
  });

  test("lets a person do everything that the site is for", async ({ page, context }) => {
    const { urls, refused } = await watch(context);
    await signUp(page, "worker@example.com");

    await page.goto("/health");
    await page.getByRole("button", { name: "Add" }).first().click();
    await page.getByPlaceholder(/^Name/).fill("Levothyroxine");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: "Levothyroxine" })).toBeVisible();

    await page.goto("/checkin");
    await page.getByRole("button", { name: "Save check-in" }).click();
    await expect(page.getByRole("heading", { name: "Saved" })).toBeVisible();

    await page.goto("/vault");
    await page
      .locator("input[type=file]")
      .setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("x") });
    await page.getByRole("button", { name: "Upload" }).click();
    await expect(page.getByText("less than 1 KB PDF")).toBeVisible();

    await page.goto("/packet");
    const packet = page.waitForEvent("download");
    await page.getByRole("button", { name: "Generate PDF" }).click();
    const file = await packet;
    expect(file.suggestedFilename()).toMatch(/^health-summary-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(
      readFileSync(await file.path())
        .subarray(0, 4)
        .toString(),
    ).toBe("%PDF");

    await page.goto("/me/sessions");
    await expect(page.getByText("This device")).toBeVisible();
    await page.goto("/home");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();

    expect(refused).toEqual([]);
    expect(strangers(urls, WEB)).toEqual([]);
  });

  test("lets a link download a document from file storage", async ({ page, context }) => {
    // The site has no download button yet. The API gives a link to the storage
    // service, which is another origin, so this shows that the policy allows it.
    const { refused } = await watch(context);
    await page.goto("/signin");
    const download = page.waitForEvent("download");
    await page.evaluate((href) => {
      const link = Object.assign(document.createElement("a"), { href });
      document.body.append(link);
      link.click();
    }, `${ELSEWHERE}/scan.pdf`);
    expect((await download).suggestedFilename()).toBe("scan.pdf");
    expect(refused).toEqual([]);
  });
});

const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

test("the build has no middleware: it would copy every upload into memory", () => {
  const manifest = JSON.parse(read("apps/web/.next/server/middleware-manifest.json")) as object;
  expect(manifest).toMatchObject({ middleware: {}, functions: {} });
  expect(existsSync(join(ROOT, "apps/web/.next/server/middleware.js"))).toBe(false);
});

// Names that analytics, advertising and session recording services go by.
const TRACKERS =
  /google-analytics|googletagmanager|gtag\(|doubleclick\.net|facebook\.net|fbevents|segment\.(com|io)|mixpanel|amplitude|hotjar|fullstory|logrocket|posthog|heap-?analytics|heapanalytics|plausible|matomo|umami|clarity\.ms|datadoghq|newrelic|nr-data|bugsnag|sentry|appsflyer|adjust\.com|branch\.io|braze|onesignal|telemetry\.(nextjs|vercel)|vercel-insights|vitals\.vercel/i;

test("no script or style that the browser gets names a tracker or has a source map", () => {
  const folder = join(ROOT, "apps/web/.next/static");
  const files = readdirSync(folder, { recursive: true, encoding: "utf8" });
  expect(files.filter((file) => file.endsWith(".map"))).toEqual([]);
  const code = files.filter((file) => /\.(js|css)$/.test(file));
  expect(code.length).toBeGreaterThan(10);
  for (const file of code) {
    const text = readFileSync(join(folder, file), "utf8");
    expect(TRACKERS.exec(text)?.[0], file).toBeUndefined();
    expect(text, file).not.toContain("sourceMappingURL");
    // Fonts and styles from elsewhere.
    if (file.endsWith(".css")) expect(text, file).not.toMatch(/url\(["']?(https?:)?\/\//);
  }
});

test("neither the website nor the phone app depends on a tracker", () => {
  // Every package that pnpm installs for the two, and for the packages they use.
  const ANALYTICS =
    /analytics|segment|mixpanel|amplitude|hotjar|fullstory|logrocket|posthog|firebase|sentry|bugsnag|datadog|newrelic|appsflyer|react-native-adjust|branch|braze|onesignal|fbsdk|facebook-pixel|clarity|matomo|plausible|admob|google-mobile-ads|tracking-transparency/i;
  const packages = readdirSync(join(ROOT, "packages")).map((name) => `packages/${name}`);
  const names = ["apps/web", "apps/mobile", ...packages].flatMap((folder) => {
    const { dependencies = {} } = JSON.parse(read(`${folder}/package.json`)) as {
      dependencies?: Record<string, string>;
    };
    return Object.keys(dependencies);
  });
  expect(names).toContain("expo");
  expect(names.filter((name) => ANALYTICS.test(name))).toEqual([]);
});
