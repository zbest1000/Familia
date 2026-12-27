// What someone answered is never replaced by something that they didn't see: not by a suggestion,
// not by an older tab, and not without a word. Each test compares with the database.

import { en } from "@familia/copy";
import { expect, type Locator, type Page } from "@playwright/test";

import { at, button, group, inDatabase, open, press } from "./health";
import { signUp, test } from "./people";

const back = (page: Page) => page.getByRole("link", { name: "Back", exact: true }).click();
const organsOf = (page: Page) => group(page, "Which of these do you have?");
const ticked = (part: Locator) =>
  part
    .locator("input:checked")
    .evaluateAll((all) => all.map((box) => box.closest("label")?.textContent));
/** What another tab saved, beside what stands in the form. */
const saved = (on: Page | Locator, text: string) =>
  on.getByRole("group", { name: `Saved now: ${text}`, exact: true });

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
