// With text at 200%, as set in a browser, nothing may need scrolling sideways.

import { expect, type Page } from "@playwright/test";

import { PAGES } from "./pages";
import { askForCode, signUp, test, turnOn } from "./people";
import { addRecords } from "./records";

/** What sticks out, so that a failure says where to look. */
const tooWide = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
    const width = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= width) return [];
    return [...document.querySelectorAll("body *")]
      .filter((el) => el.getBoundingClientRect().right > width + 1)
      .map(
        (el) =>
          `${el.tagName} ${Math.round(el.getBoundingClientRect().right)} ${el.textContent?.slice(0, 40)}`,
      );
  });

for (const width of [375, 320]) {
  test(`at ${width} px, every page fits`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 800 });
    const bad: Record<string, string[]> = {};
    const check = async (name: string) => {
      const found = await tooWide(page);
      if (found.length > 0) bad[name] = found;
    };
    const visit = async (path: string) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.getByText("Loading…")).toHaveCount(0);
      const add = page.getByRole("button", { name: /^(Add|Make an invite)$/ });
      while ((await add.count()) > 0) await add.first().click();
      await check(path);
    };
    for (const path of ["/", "/signin", "/signup", "/accept/x", "/no-such-page"]) await visit(path);
    await page.goto("/signin");
    await askForCode(page, `someone.with.a.long.address.${width}@mail.example.com`);
    await check("the code");
    const email = `large-${width}@example.com`;
    await signUp(page, email, "Maximiliana-Alexandra");
    await addRecords(page);
    for (const path of PAGES) await visit(path);
    await turnOn(page, email);
    await check("the second step");
    await page.getByRole("button", { name: "Get new recovery codes" }).click();
    await expect(page.getByRole("listitem")).toHaveCount(10);
    await check("the codes");
    expect(bad).toEqual({});
  });
}
