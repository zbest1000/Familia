// The site has one look, a light one. Someone whose device prefers a dark one gets
// the same, and can read every word of it.

import { expect, type Page } from "@playwright/test";

import { PAGES } from "./pages";
import { signUp, test } from "./people";
import { addRecords } from "./records";

/** Every text on the page with too little contrast for WCAG AA (4.5 to 1). */
const hardToRead = (page: Page) =>
  page.evaluate(() => {
    type Color = [number, number, number, number];
    const parse = (css: string): Color => {
      const [r = 0, g = 0, b = 0, a = 1] = (css.match(/[\d.]+/g) ?? []).map(Number);
      return [r, g, b, a];
    };
    const over = (top: Color, below: Color): Color => {
      const mix = (i: 0 | 1 | 2) => top[i] * top[3] + below[i] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const luminance = (color: Color) => {
      const part = (i: 0 | 1 | 2) => {
        const v = color[i] / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * part(0) + 0.7152 * part(1) + 0.0722 * part(2);
    };
    // What the browser paints behind everything: black for a dark page.
    const dark = getComputedStyle(document.documentElement).colorScheme.includes("dark");
    const canvas: Color =
      dark && matchMedia("(prefers-color-scheme: dark)").matches
        ? [18, 18, 18, 1]
        : [255, 255, 255, 1];
    const behind = (el: Element): Color => {
      const chain: Color[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        chain.unshift(parse(getComputedStyle(e).backgroundColor));
      }
      return chain.reduce((below, top) => over(top, below), canvas);
    };
    const shown = new Set<Element>();
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const el = texts.currentNode.parentElement;
      if (texts.currentNode.textContent?.trim() && el) shown.add(el);
    }
    for (const el of document.querySelectorAll("input, select, textarea")) shown.add(el);
    return [...shown]
      .filter((el) => el.getClientRects().length > 0 && !el.matches(":disabled, :disabled *"))
      .map((el) => {
        const back = behind(el);
        const example = el.matches(":placeholder-shown");
        const { color, opacity } = getComputedStyle(el, example ? "::placeholder" : null);
        const [r, g, blue, alpha] = parse(color);
        const front: Color = [r, g, blue, example ? alpha * Number(opacity) : alpha];
        const [a, b] = [over(front, back), back].map(luminance);
        const [high, low] = [Math.max(a ?? 0, b ?? 0), Math.min(a ?? 0, b ?? 0)];
        const text = (el.textContent || el.getAttribute("placeholder") || el.tagName)
          .trim()
          .slice(0, 40);
        return { text, contrast: (high + 0.05) / (low + 0.05) };
      })
      .filter(({ contrast }) => contrast < 4.5)
      .map(({ text, contrast }) => `${contrast.toFixed(2)}: ${text}`);
  });

for (const colorScheme of ["dark", "light"] as const) {
  test.describe(`on a device that prefers ${colorScheme}`, () => {
    test.use({ colorScheme });

    test("every page can be read", async ({ page }) => {
      test.setTimeout(60_000);
      const bad: Record<string, string[]> = {};
      let examples = 0;
      const visit = async (path: string) => {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
        // The two forms on the health page
        const add = page.getByRole("button", { name: "Add", exact: true });
        while ((await add.count()) > 0) await add.first().click();
        examples += await page.locator(":placeholder-shown[placeholder]").count();
        const found = await hardToRead(page);
        if (found.length > 0) bad[path] = found;
      };
      for (const path of ["/", "/signin", "/signup", "/accept/x", "/no-such-page"]) {
        await visit(path);
      }
      await signUp(page, `prefers-${colorScheme}@example.com`);
      await addRecords(page);
      for (const path of PAGES) await visit(path);
      expect(bad).toEqual({});
      // Four on the health page, where one more field is already filled in, and one on the packet page.
      expect(examples).toBeGreaterThanOrEqual(5);
    });

    test("the page is light, with light form fields", async ({ page }) => {
      await page.goto("/signin");
      const colors = await page.evaluate(() => {
        const input = document.querySelector("input");
        return [document.body, input].map((el) => el && getComputedStyle(el).backgroundColor);
      });
      expect(colors).toEqual(["rgb(255, 255, 255)", "rgb(255, 255, 255)"]);
      expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe("light");
    });
  });
}
