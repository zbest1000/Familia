// Blocking someone: quick, with its limits said first, and without a word that isn't true.

import { BLOCK_LIMITS, WAS_MEMBER_NOTE } from "@familia/copy";
import { expect, type Page } from "@playwright/test";

import { ask, familyOf, idOf, join, makeFamily, send, someone } from "./families";
import { connect, settled, signUp, test } from "./people";

const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const person = (page: Page, name: string) =>
  page.getByRole("region", { name: "People", exact: true }).getByRole("listitem").filter({
    hasText: name,
  });
const main = (page: Page) => page.locator("main").innerText();
const WARNING = "Someone you blocked is in this family.";

test("blocking says its limits first, asks no reason, and hides both", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { family, pages } = await familyOf(page, browser, "Aunts", ["Grace", "Ben"]);
  const [grace, ben] = pages as [Page, Page];
  await grace.goto(`/family/${family.id}`);
  await button(grace, "More about Ben").click();
  await settled(grace);
  await button(grace, "Block Ben").click();
  await expect(grace.getByRole("heading", { name: "Block Ben?" })).toBeFocused();
  for (const words of [
    "Ben may notice that you're gone from their list.",
    "If one of you manages a family, you still see each other's name there.",
    "Others in the family may mention either of you, or work out that someone is missing.",
  ]) {
    await expect(grace.getByText(words)).toBeVisible();
  }
  await expect(grace.locator("main").getByRole("textbox")).toHaveCount(0);
  for (const limit of BLOCK_LIMITS) await expect(grace.getByText(limit)).toBeHidden();
  await grace.getByText("What a block can't hide").click();
  for (const limit of BLOCK_LIMITS) await expect(grace.getByText(limit)).toBeVisible();

  // The way out comes first, and changes nothing.
  await settled(grace);
  await button(grace, "Cancel").click();
  await expect(person(grace, "Ben")).toHaveCount(1);
  await settled(grace);
  await button(grace, "Block Ben").click();
  await settled(grace);
  await button(grace, "Block").click();
  await expect(grace.getByRole("status")).toContainText("You blocked Ben.");
  await expect(person(grace, "Ben")).toHaveCount(0);
  await expect(person(grace, "Ada")).toHaveCount(1);
  await ben.goto(`/family/${family.id}`);
  await expect(person(ben, "Ada")).toHaveCount(1);
  expect(await main(ben)).not.toMatch(/Grace|block/i);
  await ben.goto("/family");
  await expect(ben.getByRole("heading", { name: "Your families", exact: true })).toBeVisible();
  // Everyone has the line "Blocking people".
  expect(await main(ben)).not.toMatch(/Grace|blocked/i);

  // And back.
  await grace.goto("/family");
  await expect(grace.getByText("Blocking people")).toBeVisible();
  // Whoever looks over their shoulder learns nothing.
  expect(await main(grace)).not.toMatch(/Ben|you blocked|Undo/i);
  await grace.getByText("Blocking people").click();
  await settled(grace);
  await button(grace, "Undo the block: Ben").click();
  await expect(grace.getByText("may notice that there was a block")).toBeVisible();
  await settled(grace);
  await button(grace, "Undo the block").click();
  await expect(grace.getByRole("status")).toHaveText("The block is undone.");
  await expect(grace.getByText("You haven't blocked anyone.")).toBeVisible();
  await grace.goto(`/family/${family.id}`);
  await expect(person(grace, "Ben")).toContainText("years old");
  for (const one of pages) await one.close();
});

test("on a small phone, the whole question is in sight, also with all its limits", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Small", ["Grace", "Ben"]);
  const [grace] = pages as [Page];
  await grace.setViewportSize({ width: 320, height: 640 });
  await grace.goto(`/family/${family.id}`);
  await button(grace, "More about Ben").click();
  await settled(grace);
  await button(grace, "Block Ben").click();
  const inSight = async () => {
    const bar = await grace.getByRole("navigation", { name: "Main" }).boundingBox();
    for (const part of [
      grace.getByRole("heading", { name: "Block Ben?" }),
      button(grace, "Cancel"),
      button(grace, "Block"),
    ]) {
      const box = await part.boundingBox();
      expect(box?.y).toBeGreaterThanOrEqual(0);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    }
  };
  await inSight();
  await grace.getByText("What a block can't hide").click();
  await expect(grace.getByText(BLOCK_LIMITS[0] ?? "")).toBeVisible();
  await inSight();
  // Everyone has the line about blocking, whether they blocked anyone or not.
  await page.goto("/family");
  await page.getByText("Blocking people").click();
  await expect(page.getByText("You haven't blocked anyone.")).toBeVisible();
  for (const one of pages) await one.close();
});

test("whoever blocks the person who manages the family still sees their name, not their age", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Managed", ["Grace"]);
  const [grace] = pages as [Page];
  await grace.goto(`/family/${family.id}`);
  await button(grace, "More about Ada").click();
  await settled(grace);
  await button(grace, "Block Ada").click();
  await settled(grace);
  await button(grace, "Block").click();
  await expect(grace.getByRole("status")).toContainText("You blocked Ada.");
  await expect(person(grace, "Ada")).toContainText("You blocked this person.");
  await expect(person(grace, "Ada")).not.toContainText("years old");
  await page.goto(`/family/${family.id}`);
  await expect(person(page, "Grace")).not.toContainText("years old");
  expect(await main(page)).not.toMatch(/blocked/i);
  // Nothing that the API would refuse: not how they are related, nor alerts.
  await button(page, "More about Grace").click();
  await expect(button(page, "Block Grace")).toBeVisible();
  await expect(button(page, "What is Grace to you?")).toHaveCount(0);
  await grace.close();
});

test("a link warns about someone they blocked, and says nothing when it can't tell", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Warned", ["Ben"]);
  const [ben] = pages as [Page];
  const grace = await someone(browser, "warned-grace@example.com", "Grace");
  const other = await makeFamily(grace, "Grace and Ben");
  await join(grace, ben, other);

  // Before a block there is nothing to say, and nothing is said.
  await grace.goto(family.url);
  await expect(button(grace, "Ask to join")).toBeVisible();
  expect(await main(grace)).not.toMatch(/block/i);
  await send(grace, "POST", "blocks", { userId: await idOf(ben) });
  await grace.reload();
  await expect(grace.getByRole("alert").filter({ hasText: WARNING })).toBeVisible();
  // Asking stays possible.
  await settled(grace);
  await grace.getByLabel("I agree that this family sees my name and age").check();
  await button(grace, "Ask to join").click();
  await expect(grace.getByText("We asked Ada.")).toBeVisible();

  // Someone who was in it before can't be told.
  await send(ben, "DELETE", `families/${family.id}/me`);
  await ben.goto(family.url);
  await expect(ben.getByText(WAS_MEMBER_NOTE)).toBeVisible();
  await expect(ben.getByText(WARNING)).toHaveCount(0);
  for (const one of [ben, grace]) await one.close();
});

test("the person who manages the family is told if they blocked who asks, and others if one joins", async ({
  page,
  browser,
}) => {
  const { family, pages } = await familyOf(page, browser, "Asked by", ["Cleo"]);
  const [cleo] = pages as [Page];
  const ben = await someone(browser, "asked-by-ben@example.com", "Ben");
  const id = await idOf(ben);
  // Both know Ben from another family.
  const other = await makeFamily(ben, "Bens");
  for (const one of [page, cleo]) {
    await join(ben, one, other);
    await send(one, "POST", "blocks", { userId: id });
  }
  await ask(ben, family);
  await page.goto(`/family/${family.id}`);
  const request = page.getByRole("region", { name: "Asking to join" });
  await expect(request.getByText("Ben", { exact: true })).toBeVisible();
  await expect(request.getByText("You blocked this person.")).toBeVisible();
  await expect(request.getByText("years old")).toHaveCount(0);
  await settled(page);
  await button(page, "Approve: Ben").click();
  await expect(page.getByRole("status")).toHaveText("Ben is now in the family.");

  await cleo.goto("/home");
  const notice =
    "Someone you blocked is in Asked by. You don't see each other there, unless one of you manages it.";
  // Others may see that page, so it doesn't say whom she blocked.
  await expect(cleo.getByText("There is news about one of your families.")).toBeVisible();
  expect(await main(cleo)).not.toMatch(/blocked/i);
  // Opening the family doesn't make it go: only having read it does.
  await cleo.goto(`/family/${family.id}`);
  await expect(person(cleo, "Ada")).toHaveCount(1);
  expect(await main(cleo)).not.toContain("Ben");
  await cleo.goto("/family");
  await expect(cleo.getByText(notice)).toBeVisible();
  await settled(cleo);
  await button(cleo, /^Got it: Someone you blocked/).click();
  await expect(cleo.getByText(notice)).toHaveCount(0);
  for (const one of [ben, cleo]) await one.close();
});

test("someone known only from an old invite can be blocked, and one without a name undone", async ({
  page,
  browser,
}) => {
  const [mine, theirs] = ["old-block@example.com", "old-block-other@example.com"];
  await signUp(page, mine);
  const other = await someone(browser, theirs, "Grace");
  await connect(mine, theirs, { proposed: "1" });
  await page.goto("/family");
  await settled(page);
  await button(page, "Block Grace").click();
  await settled(page);
  await button(page, "Block").click();
  await expect(page.getByRole("status")).toContainText("You blocked Grace.");
  await expect(page.getByRole("button", { name: /^Agree: / })).toHaveCount(0);
  await other.goto("/family");
  expect(await main(other)).not.toMatch(/Ada|block/i);

  await page.route(/\/api\/blocks$/, async (route) => {
    const res = await route.fetch();
    const all = (await res.json()) as object[];
    const blockedAt = "2026-12-05T10:00:00.000Z";
    await route.fulfill({
      response: res,
      json: all.map((one) => ({ ...one, firstName: null, lastName: null, blockedAt })),
    });
  });
  await page.reload();
  await page.getByText("Blocking people").click();
  await expect(page.getByText("Someone you blocked on 5 December 2026")).toBeVisible();
  await other.close();
});
