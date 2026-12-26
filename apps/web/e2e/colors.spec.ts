// The site has one look, a light one. Someone whose device prefers a dark one gets
// the same, and can read every word of it.

import { expect } from "@playwright/test";

import { hardToRead } from "./contrast";
import { PAGES } from "./pages";
import { signUp, test } from "./people";
import { addRecords } from "./records";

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
