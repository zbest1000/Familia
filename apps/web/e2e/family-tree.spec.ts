// The tree of a family: people say what someone is to them, and get a place for them.

import { expect, type Locator, type Page } from "@playwright/test";

import { hardToRead } from "./contrast";
import { familyOf, idOf, send } from "./families";
import { settled, test } from "./people";

const button = (on: Page | Locator, name: string) => on.getByRole("button", { name, exact: true });
/** The people in a group of the tree, or below it. */
const group = (page: Page, name: string) => page.getByRole("list", { name, exact: true });

async function answer(page: Page, name: string, type: string) {
  await button(page, `What is ${name} to you?`).click();
  const field = page.getByLabel(`What is ${name} to you?`);
  await expect(field).toBeFocused();
  await field.selectOption(type);
  await button(page, "Save").click();
}

test("people get their place in the tree by what someone says about them", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const { family, pages } = await familyOf(page, browser, "Tree", ["Grace", "Ben", "Cem"]);
  const [grace, ben] = pages as [Page, Page, Page];
  await page.goto(`/family/${family.id}`);
  await page.getByRole("link", { name: "See the family tree" }).click();
  await expect(page.getByRole("heading", { name: "Family tree", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/^Family tree/);

  // Nobody has a place before Ada says so.
  const waiting = group(page, "Not in the tree yet");
  await expect(waiting.getByRole("listitem")).toHaveCount(3);
  // Ada and the three others.
  await expect(page.getByText(/^\d+ years old$/)).toHaveCount(4);
  await answer(page, "Grace", "Parent");
  await expect(page.getByRole("status")).toBeFocused();
  await expect(page.getByRole("status")).toHaveText("Saved. Grace is to you: Parent.");
  await expect(group(page, "Parents").getByText("Grace", { exact: true })).toBeVisible();
  await answer(page, "Ben", "Grandchild");
  await expect(group(page, "Grandchildren").getByText("Ben", { exact: true })).toBeVisible();
  await answer(page, "Cem", "Guardian");
  await expect(group(page, "Other people close to you").getByText("Cem")).toBeVisible();
  await expect(waiting).toHaveCount(0);

  // The lists alone tell the generations: Ada is below Grace, and Ben is below Ada.
  const generation = (below: number) =>
    page
      .getByRole("region", { name: "Your tree" })
      .locator(["ul", ...Array.from({ length: below }, () => "li > ul")].join(" > "))
      .first();
  await expect(generation(1)).toContainText("Ada");
  await expect(generation(1)).not.toContainText("Grace");
  await expect(generation(2)).toContainText("Ben");
  await expect(generation(2)).not.toContainText("Ada");

  // Grace confirms from her side. She doesn't learn what Ben and Cem are to Ada.
  await grace.goto(`/family/${family.id}/tree`);
  await expect(grace.getByText("Ada said what you are to them: Parent.")).toBeVisible();
  await expect(group(grace, "Not in the tree yet").getByRole("listitem")).toHaveCount(3);
  expect(await grace.locator("main").innerText()).not.toMatch(/Guardian|Grandchild|blood/);
  await settled(grace);
  await button(grace, "Ada is to me: Child").click();
  await expect(group(grace, "Children").getByText("Ada", { exact: true })).toBeVisible();

  // An answer that can't be right with the other one, and then a change of it.
  await button(grace, "Change what Ada is to you").click();
  await grace.getByLabel("What is Ada to you?").selectOption("Parent");
  await button(grace, "Save").click();
  await expect(group(grace, "Parents")).toContainText("Is yours right?");
  await button(grace, "Change what Ada is to you").click();
  await grace.getByLabel("What is Ada to you?").selectOption("Not sure");
  await button(grace, "Save").click();
  await expect(group(grace, "Not in the tree yet").getByText("Ada", { exact: true })).toBeVisible();

  // It fits a small screen with large text, can be read, and is large enough for a finger.
  await send(ben, "PUT", `families/people/${await idOf(page)}/relationship`, { type: "sibling" });
  for (const [width, size] of [
    [320, "100%"],
    [320, "200%"],
    [1280, "100%"],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/family/${family.id}/tree`);
    await expect(group(page, "Grandchildren")).toContainText("Is yours right?");
    await button(page, "Change what Ben is to you").click();
    await expect(page.getByLabel("What is Ben to you?")).toBeVisible();
    const wrong = await page.evaluate((fontSize) => {
      document.documentElement.style.fontSize = fontSize;
      const found = document.documentElement.scrollWidth > window.innerWidth ? ["too wide"] : [];
      for (const el of document.querySelectorAll("main *")) {
        if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && el.tagName !== "SELECT") {
          found.push(`cut: ${el.textContent}`);
        }
        const { width, height } = el.getBoundingClientRect();
        if (el.matches("a, button, select") && (height < 44 || width < 44)) {
          found.push(`small: ${el.textContent}`);
        }
      }
      return found;
    }, size);
    expect(wrong, `${width} px, ${size}`).toEqual([]);
    expect(await hardToRead(page)).toEqual([]);
  }
});

test("someone who blocked this person is not in the tree, which says nothing about it", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const { family, pages } = await familyOf(page, browser, "Missing", ["Grace", "Ben"]);
  const [grace, ben] = pages as [Page, Page];
  await send(grace, "PUT", `families/people/${await idOf(ben)}/relationship`, { type: "sibling" });
  await grace.goto(`/family/${family.id}/tree`);
  await expect(group(grace, "Brothers and sisters")).toContainText("Ben");

  await send(ben, "POST", "blocks", { userId: await idOf(grace) });
  // The page was open. What she says then gets the answer as for someone who left.
  await button(grace, "Change what Ben is to you").click();
  await expect(grace.getByRole("alert").filter({ hasText: "Ben" })).toHaveText(
    "You no longer share a family with Ben.",
  );
  await expect(group(grace, "Brothers and sisters")).toHaveCount(0);
  const tree = grace.locator("main");
  await expect(tree.getByRole("region", { name: "Your tree" })).not.toContainText("Ben");
  await grace.reload();
  await expect(tree).toContainText("Ada");
  expect(await tree.innerText()).not.toMatch(/Ben|block/i);
});
