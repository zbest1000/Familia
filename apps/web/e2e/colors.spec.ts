// The site has one look, a light one. Someone whose device prefers a dark one gets
// the same, and can read every word of it.

import { expect, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { inGroups, PAGES } from "./pages";
import { signUp, test } from "./people";
import { addRecords } from "./records";

async function canBeRead(page: Page, paths: string[]): Promise<void> {
  const bad: Record<string, string[]> = {};
  let examples = 0;
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    examples += await page.locator(":placeholder-shown[placeholder]").count();
    const found = await hardToRead(page);
    if (found.length > 0) bad[path] = found;
  }
  expect(bad).toEqual({});
  // Forms say it above the field instead, where it can be read while typing.
  expect(examples).toBe(0);
}

for (const colorScheme of ["dark", "light"] as const) {
  test.describe(`on a device that prefers ${colorScheme}`, () => {
    test.use({ colorScheme });

    for (const [i, group] of inGroups(PAGES).entries()) {
      test(`${group[0]} to ${group.at(-1)} can be read`, async ({ page }) => {
        await signUp(page, `prefers-${colorScheme}-${i}@example.com`);
        await addRecords(page);
        await canBeRead(page, group);
      });
    }

    test("the pages before signing in can be read", async ({ page }) => {
      await canBeRead(page, ["/", "/signin", "/signup", "/accept", "/no-such-page"]);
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
