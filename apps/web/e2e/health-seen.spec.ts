// What someone answered is never replaced by something that they didn't see: not by a suggestion,
// not by an older tab, and not without a word. Each test compares with the database.

import { en } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { at, button, group, heading, inDatabase, open, press, rows } from "./health";
import { control, settled, signUp, test } from "./people";

const main = (page: Page) => page.getByRole("main");
const alert = (page: Page | Locator) => page.getByRole("alert");
const answersOf = async (email: string) => (await inDatabase(email)).answers;
const organsOf = (page: Page) => group(page, "Which of these do you have?");
const nameBox = (on: Page | Locator) => on.getByLabel("Name", { exact: true });
const ticked = (part: Locator) =>
  part
    .locator("input:checked")
    .evaluateAll((all) => all.map((box) => box.closest("label")?.textContent));

test.describe("the sex at birth, changed twice", () => {
  const all = ["cervix", "uterus", "ovaries", "breasts"];
  const change = async (page: Page, email: string) => {
    await signUp(page, email);
    await open(page, 1);
    await page.getByLabel("Female", { exact: true }).check();
    await organsOf(page).getByLabel("Uterus").uncheck(); // she had surgery
    await press(page, "Continue");
    await at(page, 2);
    await open(page, 1);
    await page.getByLabel("Male", { exact: true }).check();
    await button(page, "Tick what usually fits").click();
    await page.getByLabel("Female", { exact: true }).check();
  };

  test("says that the organs were ticked for the other, and offers the saved ones", async ({
    page,
  }) => {
    const email = "sex-twice@example.com";
    await change(page, email);
    const organs = organsOf(page);
    await expect(organs.getByRole("status")).toHaveText(en["health.organs.kept"]);
    await expect(button(organs, "Tick what usually fits")).toHaveCount(0);
    await button(organs, "Use my saved answer").click();
    expect(await ticked(organs)).toEqual(["Cervix", "Ovaries", "Breasts"]);
    await expect(organs.getByRole("status")).toBeEmpty();
    await expect(organs.getByLabel("Cervix")).toBeFocused();
    await press(page, "Continue");
    await at(page, 2);
    expect(await inDatabase(email)).toMatchObject({
      sexAtBirth: "female",
      answers: { organs: { value: all.filter((one) => one !== "uterus") } },
    });
  });

  test("also if they take it back instead", async ({ page }) => {
    const email = "sex-taken-back@example.com";
    await change(page, email);
    await page.getByLabel("Male", { exact: true }).check();
    await button(group(page, "Sex at birth"), "Take my answer back").click();
    await expect(organsOf(page).getByRole("status")).toHaveText(en["health.organs.kept"]);
  });
});

test.describe("'Yes, I'll add them' and then one that is over", () => {
  test("is enough on each screen", async ({ page }) => {
    const email = "only-past@example.com";
    await signUp(page, email);
    const over = async () => {
      await page.getByLabel("Do you have this now?").selectOption("No, it's over");
      await press(page, "Save");
      await expect(page.getByText(en["health.records.added"])).toBeVisible();
      await expect(main(page).locator("input:checked")).toHaveCount(0);
      await expect(main(page)).toContainText("In your records, but not as something current");
      await press(page, "Continue");
    };
    await open(page, 4);
    await page.getByLabel("Yes, I'll add my conditions").click();
    await settled(page);
    await nameBox(page).fill("Breast cancer");
    await over();
    await at(page, 5);
    expect(await rows(email, "condition")).toMatchObject([
      { name: "Breast cancer", status: "resolved" },
    ]);
    expect(await inDatabase(email)).toMatchObject({ answers: {}, seenScreens: [4] });

    // It counts as answered, so nobody is sent back to it as skipped.
    await page.goto("/me/health");
    await expect(main(page)).toContainText("You've answered 1 of 7 parts.");
    const part = page.getByRole("region", { name: "Conditions" });
    await expect(part).toContainText(en["health.records.onlyPast"]);
    await expect(part).not.toContainText("Not answered");
    await expect(button(part, "Change: Conditions")).toBeVisible();
  });

  test("the same for an allergy and a medication, also in Me", async ({ page }) => {
    const email = "only-past-me@example.com";
    await signUp(page, email);
    await page.goto("/me/health");
    for (const [title, yes, name, kind, no] of [
      ["Allergies", "Yes, I'll add my allergies", "What you're allergic to", "allergy", "inactive"],
      ["Medications", "Yes, I'll add what I take", "Name", "medication", "stopped"],
    ] as const) {
      const part = page.getByRole("region", { name: title });
      await button(part, `Answer: ${title}`).click();
      await settled(page);
      await part.getByLabel(yes).click();
      await settled(page);
      await part.getByLabel(name, { exact: true }).fill("Penicillin");
      if (kind === "allergy") await part.getByLabel("Type").selectOption({ index: 1 });
      await part.getByLabel(/^Do you (have|take) this now/).selectOption(no);
      await button(part, "Save").click();
      await expect(part.getByText(en["health.records.added"])).toBeVisible();
      await settled(page);
      await button(part, "Save").click();
      await expect(part.getByText("Saved.")).toBeVisible();
      expect(await rows(email, kind)).toHaveLength(1);
    }
    expect(await answersOf(email)).toEqual({});
  });

  test("but not one that was there before", async ({ page }) => {
    const email = "past-before@example.com";
    await signUp(page, email);
    await control("import", email, {
      kind: "condition",
      fields: JSON.stringify({ name: "Asthma", status: "resolved" }),
    });
    await open(page, 4);
    await page.getByLabel("Yes, I'll add my conditions").click();
    await press(page, "Back");
    await expect(page.getByLabel("Yes, I'll add my conditions")).toBeChecked();
    await press(page, "Continue");
    await expect(alert(main(page))).toHaveText(en["health.conditions.addOne"]);
  });
});

test("what was said about all relatives doesn't go without a word", async ({ page }) => {
  const email = "relatives-a-word@example.com";
  await signUp(page, email);
  const add = async () => {
    await press(page, "Add someone");
    await page.getByLabel("Who had it?").selectOption("Mother");
    await page.getByLabel("Which cancer?").selectOption("Breast cancer");
    await press(page, "Save");
    await expect(page.getByText("Mother: Breast cancer")).toBeVisible();
  };
  const news = page.getByRole("main").getByRole("status");
  await open(page, 7);
  await page.getByLabel("I'd rather not say").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await open(page, 7);
  await add();
  const others = `Your earlier "I'd rather not say" was about all of them, so we don't keep it for the others.`;
  await expect(news.filter({ hasText: "It's saved." })).toHaveText(`It's saved. ${others}`);
  expect(await answersOf(email)).toEqual({});

  await settled(page);
  await page.getByLabel("I don't know about the others").check();
  await press(page, "Continue");
  await expect(heading(page, "That's it for now")).toBeVisible();
  await open(page, 7);
  await press(page, "Remove Mother: Breast cancer");
  await press(page, "Remove it for good");
  await expect(news.filter({ hasText: "It's removed." })).toHaveText(
    `It's removed. Your earlier "I don't know about the others" was only about the others, so we don't keep it for all of them.`,
  );
  expect(await answersOf(email)).toEqual({});

  // The same if it wasn't saved yet. Without such an answer there is nothing to say.
  await settled(page);
  await page.getByLabel("I'd rather not say").check();
  await add();
  await expect(news.filter({ hasText: "It's saved." })).toHaveText(`It's saved. ${others}`);
  await press(page, "Remove Mother: Breast cancer");
  await press(page, "Remove it for good");
  await expect(news.filter({ hasText: "It's removed." })).toHaveText("It's removed.");
});
