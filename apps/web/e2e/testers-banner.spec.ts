// While only testers use the site, every page says so, above all of its content.

import { createServer } from "node:http";

import { en } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { PORTS } from "../playwright.config";

import { startWeb, stopWeb } from "./own-web";
import { PAGES } from "./pages";
import { signIn, signUp, test } from "./people";

const TEXT = en["testers.banner"];
const banner = (page: Page) => page.getByText(TEXT, { exact: true });

/** What is wrong with the banner on this page, for someone who sees it and for a screen reader. */
const problems = (page: Page) =>
  page.evaluate((text) => {
    const root = document.querySelector("dialog[open]") ?? document.body;
    const [box, ...more] = [...root.querySelectorAll("*")].filter(
      (el) => el.childElementCount === 0 && el.textContent === text && !el.closest("[hidden]"),
    );
    if (!box) return ["it is not there"];
    // A form that takes the focus when it opens can scroll the page a little, sooner or later.
    // Where the banner is in the page is what counts, so look from the top, in the same step
    // as the measuring: nothing can scroll in between.
    window.scrollTo(0, 0);
    const { left, right, top, bottom } = box.getBoundingClientRect();
    const covered = [...root.querySelectorAll("*")].filter((el) => {
      const other = el.getBoundingClientRect();
      const apart = el.contains(box) || !other.width || !other.height;
      return el !== box && !apart && other.top < bottom && other.bottom > top;
    });
    const onTop = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    const first = document.createTreeWalker(root, NodeFilter.SHOW_TEXT).nextNode();
    return [
      ...(more.length > 0 ? ["it is there more than once"] : []),
      ...covered.map((el) => `it shares its place with ${el.tagName} ${el.textContent}`),
      ...(onTop === box ? [] : [`${onTop?.tagName} is on top of it`]),
      ...(top < 0 || left < 0 || right > innerWidth ? ["part of it is out of sight"] : []),
      ...(box.scrollWidth > box.clientWidth ? ["its text is cut off"] : []),
      ...(first?.parentElement === box ? [] : ["it does not come first"]),
      ...(box.closest("[aria-live], [role=status], [role=alert]") ? ["it interrupts"] : []),
      ...(box.closest("[aria-hidden=true], [inert]") ? ["a screen reader skips it"] : []),
    ];
  }, TEXT);

for (const [width, textSize] of [
  [375, "200%"],
  [375, "100%"],
  [1280, "100%"],
] as const) {
  test(`every page has it, at ${width} px with text at ${textSize}`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });
    const bad: Record<string, string[]> = {};
    const check = async (name: string) => {
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), textSize);
      const found = await problems(page);
      if (found.length > 0) bad[name] = found;
    };
    const visitAll = async (who: string) => {
      for (const path of [...PAGES, "/no-such-page"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
        await check(`${path}, ${who}`);
      }
    };
    await visitAll("signed out");
    const email = `banner-${width}-${textSize.slice(0, 3)}@example.com`;
    await signUp(page, email);
    await visitAll("signed in");

    // It cannot be dismissed: nothing to press, and Escape does nothing.
    await expect(page.getByRole("complementary").locator("button, a")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(banner(page)).toBeVisible();

    // What takes the place of a page while nobody knows who is signed in.
    await page.goto("/checkin");
    await expect(page.getByRole("button", { name: "Save check-in" })).toBeVisible();
    await page.route("**/api/users/me", (route) => route.abort());
    const other = await context.newPage();
    await signIn(other, email);
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 15_000 });
    await page.bringToFront();
    await check("hidden, without an answer");
    expect(bad).toEqual({});
  });
}

test("the server's setting decides, for each request", async ({ page }) => {
  // Only for requests that say so. The first ones ask whether the server has started, and
  // it looks at its settings only then: without TESTERS_ONLY it would refuse the drafts.
  const byHeader = `
    import { subscribe } from "node:diagnostics_channel";
    subscribe("http.server.request.start", ({ request }) => {
      if (!request.headers["x-testers"]) return;
      process.env.TESTERS_ONLY = request.headers["x-testers"] === "1" ? "1" : "";
      process.env.FAMILY_ENABLED = request.headers["x-break"] ? "broken" : "1";
    });`;
  const api = createServer((_, res) => res.writeHead(401).end("{}"));
  const web = await startWeb(api, 60, { after: byHeader });
  try {
    const url = `http://localhost:${PORTS.ownWeb}/accept`;
    await page.setExtraHTTPHeaders({ "x-testers": "off" });
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    // An emergency number that nobody has reviewed is not shown there, nor its source.
    const sos = `http://localhost:${PORTS.ownWeb}/sos`;
    await page.goto(sos);
    await page.getByLabel("Country you are in").selectOption("United States");
    await expect(page.getByText(en["emergency.call.unknown"])).toBeVisible();
    await expect(page.getByRole("link", { name: /^(Call|Source)/ })).toHaveCount(0);

    await page.setExtraHTTPHeaders({ "x-testers": "1" });
    await page.goto(sos);
    await page.getByLabel("Country you are in").selectOption("United States");
    await expect(page.getByRole("link", { name: "Call 911" })).toBeVisible();
    await expect(page.getByText(en["emergency.call.notReviewed"])).toBeVisible();
    await page.goto(url);
    await expect(banner(page)).toBeVisible();

    // Also above a page that breaks.
    await page.setExtraHTTPHeaders({ "x-testers": "1", "x-break": "1" });
    expect((await page.goto(url))?.status()).toBe(500);
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(banner(page)).toBeVisible();
  } finally {
    await stopWeb(api, web);
  }
});
